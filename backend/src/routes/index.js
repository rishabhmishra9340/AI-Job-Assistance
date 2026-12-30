import { AsyncResource } from 'node:async_hooks';
import { Router } from 'express';
import multer from 'multer';
import { asyncHandler as h, httpError } from '../utils/errors.js';
import { isSupported } from '../services/resume.service.js';
import * as profile from '../controllers/profile.controller.js';
import * as jobs from '../controllers/jobs.controller.js';
import * as apps from '../controllers/applications.controller.js';
import * as dashboard from '../controllers/dashboard.controller.js';
import * as settings from '../controllers/settings.controller.js';
import * as browser from '../controllers/browser.controller.js';
import * as queue from '../controllers/queue.controller.js';
import * as outreach from '../controllers/outreach.controller.js';
import { body, check, query, objectIdParam } from '../utils/validate.js';
import * as rules from './rules.js';

const uploads = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 5, parts: 10 },
  fileFilter: (_req, file, cb) =>
    isSupported(file) ? cb(null, true) : cb(httpError(400, 'Only PDF and DOCX files are supported', 'UNSUPPORTED_FILE')),
});

// Reading a file ends in the network's own callback, which has lost whose request it is (see demo/tenant.js).
const upload = (req, res, next) => uploads.single('resume')(req, res, AsyncResource.bind(next));

// The page says which day it is for the user: the server may be in another time zone.
const requiredQuery = (props) => (req, _res, next) => {
  try { check({ type: 'object', props }, req.query); next(); } catch (err) { next(err); }
};

const r = Router();

// Every :id / :jobId must be a MongoDB id; checked once here for all routes.
r.param('id', objectIdParam);
r.param('jobId', objectIdParam);

// Resume profile (Module 1) + search settings (Module 2)
r.get('/profile', h(profile.getProfile));
r.post('/profile/resume', upload, h(profile.uploadResume));
r.put('/profile', body(rules.profileUpdate), h(profile.updateProfile));
r.put('/profile/preferences', body(rules.preferencesUpdate, rules.preferencesCheck), h(profile.updatePreferences));
r.put('/profile/writing', body(rules.writingUpdate), h(profile.updateWriting));
r.get('/profile/writing/defaults', h(profile.writingDefaults));
r.get('/profile/search-suggestions', h(profile.searchSuggestions));

// Dashboard (Module 4)
r.get('/dashboard/stats', query(rules.statsQuery), h(dashboard.stats));

// Jobs: discovery (Module 2) + matching (Module 3)
r.get('/jobs', query(rules.jobsQuery), h(jobs.listJobs));
r.post('/jobs/discover', h(jobs.discover));
r.post('/jobs/import-url', body(rules.importUrl), h(jobs.importUrl));
r.post('/jobs/import-text', body(rules.importText), h(jobs.importText));
r.post('/jobs/match', body(rules.startMatch), h(jobs.startMatch));
r.get('/jobs/match/status', h(jobs.matchStatus));
r.get('/jobs/:id', h(jobs.getJob));
r.post('/jobs/:id/match', h(jobs.rematch));
r.patch('/jobs/:id', body(rules.setHidden), h(jobs.setHidden));
r.post('/jobs/:jobId/application', h(apps.saveForJob)); // Save Job / Prepare Application

// Applications (Modules 5 + 6)
r.get('/applications', query(rules.applicationsQuery), h(apps.list));
r.get('/applications/:id', h(apps.get));
r.patch('/applications/:id', body(rules.applicationUpdate, rules.applicationUpdateCheck), h(apps.update));
r.delete('/applications/:id', h(apps.remove));
r.post('/applications/:id/generate', body(rules.generate), h(apps.generate));
r.post('/applications/:id/answers', body(rules.answers), h(apps.answerQuestions)); // extra questions only
r.post('/applications/:id/tailor-resume', h(apps.tailorResume)); // only when the user asks
r.get('/applications/:id/tailored-file', h(apps.tailoredFileInfo));
r.post('/applications/:id/tailored-file', body(rules.tailoredFile), h(apps.makeTailoredFile)); // only when the user asks
r.get('/applications/:id/tailored-file/download', h(apps.downloadTailoredFile));
r.post('/applications/:id/tailored-file/upload', upload, h(apps.uploadEditedFile)); // this job only
r.delete('/applications/:id/tailored-file', h(apps.removeTailoredFile));
r.put('/applications/:id/package', body(rules.packageUpdate), h(apps.updatePackage));
r.get('/applications/:id/review', h(apps.review));
r.post('/applications/:id/approve', body(rules.confirmed), h(apps.approve));
r.post('/applications/:id/applied', body(rules.confirmed), h(apps.markApplied));
r.post('/applications/:id/assist', body(rules.confirmed), h(apps.assist));

// Apply queue: many applications, one after another (the user still submits each one)
r.get('/queue', h(queue.list));
r.post('/queue', body(rules.queueAdd), h(queue.add));
r.post('/queue/best', body(rules.queueAddBest), h(queue.addBest));
r.post('/queue/answer', body(rules.queueAnswer), h(queue.answerForAll));
r.post('/queue/tailor', h(queue.tailorAll));
r.post('/queue/approve', body(rules.queueApprove), h(queue.approve));
r.post('/queue/next', body(rules.confirmed), h(queue.next));
r.delete('/queue/finished', h(queue.clearFinished));
r.get('/queue/:id', h(queue.status));
r.post('/queue/:id/done', body(rules.confirmed), h(queue.done));
r.post('/queue/:id/skip', h(queue.skip));
r.post('/queue/:id/requeue', h(queue.requeue));
r.delete('/queue/:id', h(queue.remove));

// Outreach: people to write to about a job, and when to follow up (the user sends every message)
r.get('/outreach', requiredQuery(rules.outreachDay), h(outreach.overview));
r.put('/outreach/settings', body(rules.outreachSettings), h(outreach.saveSettings));
r.post('/outreach/jobs/:jobId', body(rules.outreachDay), h(outreach.chooseJob));
r.delete('/outreach/jobs/:jobId', h(outreach.skipJob));
r.post('/outreach/jobs/:jobId/contacts', body(rules.contactAdd), h(outreach.addContact));
r.patch('/outreach/contacts/:id', body(rules.contactUpdate), h(outreach.updateContact));
r.post('/outreach/contacts/:id/sent', body(rules.contactSent), h(outreach.markSent));
r.post('/outreach/contacts/:id/undo', h(outreach.undoSent));
r.delete('/outreach/contacts/:id', h(outreach.removeContact));

// Manual job-site searches (links only) + the shared assistant browser
r.get('/search-links', h(browser.searchLinks));
r.get('/browser', h(browser.browserStatus));
r.delete('/browser', h(browser.closeBrowserWindow));

// Settings
r.get('/settings/status', h(settings.status));

export default r;
