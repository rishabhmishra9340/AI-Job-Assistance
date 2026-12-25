import Application, { APPLICATION_STATUSES } from '../models/Application.js';
import * as service from '../services/application.service.js';
import { assistSupport, startAssist } from '../services/form-assist.service.js';
import { httpError } from '../utils/errors.js';
import * as tailored from '../services/tailored-resume.service.js';
import Profile from '../models/Profile.js';

const rx = (s) => new RegExp(String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

export async function list(req, res) {
  const filter = {};
  if (APPLICATION_STATUSES.includes(req.query.status)) filter.status = req.query.status;
  if (req.query.q) filter.$or = [{ jobTitle: rx(req.query.q) }, { company: rx(req.query.q) }];
  const apps = await Application.find(filter)
    .select('-package')
    .populate('job', 'match.score match.category location postedAt')
    .sort({ updatedAt: -1 })
    .lean();
  res.json({ applications: apps, statuses: APPLICATION_STATUSES });
}

export async function get(req, res) {
  const application = await service.getApplication(req.params.id);
  res.json({ application, assist: assistSupport(application.applyUrl) });
}

// "Save Job": creates the tracker entry (status Saved), or returns the existing one.
export async function saveForJob(req, res) {
  const { application, created } = await service.ensureApplication(req.params.jobId);
  res.status(created ? 201 : 200).json({ application, created });
}

export async function generate(req, res) {
  const questions = Array.isArray(req.body?.customQuestions) ? req.body.customQuestions : [];
  res.json(await service.generatePackage(req.params.id, { customQuestions: questions }));
}

export async function answerQuestions(req, res) {
  const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
  if (!questions.length) throw httpError(400, 'Send at least one question.');
  res.json(await service.answerQuestions(req.params.id, { questions }));
}

export async function tailorResume(req, res) {
  res.json(await service.tailorResumeForApplication(req.params.id));
}

export async function updatePackage(req, res) {
  res.json(await service.updatePackage(req.params.id, req.body ?? {}));
}

export async function review(req, res) {
  res.json(await service.reviewDetails(req.params.id));
}

export async function approve(req, res) {
  if (req.body?.confirm !== true) throw httpError(400, 'Approval must be confirmed explicitly.');
  res.json(await service.approve(req.params.id, { resumeVersion: req.body?.resumeVersion }));
}

export async function markApplied(req, res) {
  if (req.body?.confirm !== true) throw httpError(400, 'Confirm that you submitted the application yourself.');
  res.json(await service.markApplied(req.params.id, { resumeVersion: req.body?.resumeVersion }));
}

export async function update(req, res) {
  const { status, notes, appliedAt, resumeVersion } = req.body ?? {};
  res.json(await service.updateTracking(req.params.id, { status, notes, appliedAt, resumeVersion }));
}

export async function assist(req, res) {
  if (req.body?.confirm !== true) throw httpError(400, 'Confirm that you want the form filled in a browser window.');
  res.json(await startAssist(req.params.id));
}

export async function remove(req, res) {
  const removed = await Application.findByIdAndDelete(req.params.id);
  if (!removed) throw httpError(404, 'Application not found');
  await tailored.dropTailored(removed._id);
  res.json({ deleted: true, id: removed.id });
}

// Tailored resume file: your own .docx, re-ordered for this job (design unchanged).
export async function tailoredFileInfo(req, res) {
  const app = await Application.findById(req.params.id);
  if (!app) throw httpError(404, 'Application not found');
  res.json(await tailored.tailoredInfo(app, await Profile.current()));
}

export async function makeTailoredFile(req, res) {
  res.json(await tailored.makeTailoredResume(req.params.id, req.body?.haveSkills));
}

export async function downloadTailoredFile(req, res) {
  const format = req.query.format === 'pdf' ? 'pdf' : 'docx';
  const { buffer, fileName, mimeType } = await tailored.tailoredDownload(req.params.id, format);
  res.set('Cache-Control', 'no-store');
  res.attachment(fileName); // Content-Disposition with a safely encoded name
  res.type(mimeType);
  res.send(buffer);
}

export async function uploadEditedFile(req, res) {
  res.json(await tailored.uploadEditedResume(req.params.id, req.file));
}

export async function removeTailoredFile(req, res) {
  res.json(await tailored.removeTailored(req.params.id));
}
