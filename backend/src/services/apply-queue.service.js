import QueueItem from '../models/QueueItem.js';
import Application, { SUBMITTED_STATUSES } from '../models/Application.js';
import Job from '../models/Job.js';
import Profile from '../models/Profile.js';
import { ensureApplication, generatePackage, reviewDetails, approve, markApplied } from './application.service.js';
import { assistSupport, startAssist, assistState, closeAssist } from './form-assist.service.js';
import { fillTemplate } from './free-ai.service.js';
import { httpError } from '../utils/errors.js';
import { makeTailoredResume, tailoredInfoMany } from './tailored-resume.service.js';
import { isDocx } from './resume-docx.service.js';

/*
 * Apply queue: go through many applications one after another.
 * - Adding a job prepares its application (cover letter + answers) the same way the application page does.
 * - Questions the profile can't answer are collected across the queue, so one answer can serve every job.
 * - Nothing is filled before the user approves (one confirmation can approve several reviewed applications).
 * - Only one form is open at a time. Greenhouse, Lever and Ashby forms are filled in the assistant
 *   browser; other sites (e.g. SmartRecruiters, which blocks automated browsers) are opened by the user
 *   in their own browser with the text ready to copy.
 * - Nothing is ever submitted here: the user presses Submit on the site, then marks it applied.
 */

const MAX_ADD = 50;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The question with the company's name as {company}, so the same question groups across jobs. */
function templateQuestion(question, company) {
  const q = String(question ?? '').trim();
  return company ? q.replace(new RegExp(esc(company), 'gi'), '{company}') : q;
}
const groupKey = (q) => q.toLowerCase().replace(/[^a-z0-9{}]+/g, ' ').trim();

async function nextPosition() {
  const last = await QueueItem.findOne().sort({ position: -1 }).select('position').lean();
  return (last?.position ?? 0) + 1;
}

/** Adds jobs to the end of the queue, preparing each application. Returns what happened to each job. */
export async function addJobs(jobIds) {
  const results = [];
  for (const jobId of [...new Set(jobIds.map(String))].slice(0, MAX_ADD)) {
    try {
      const { application } = await ensureApplication(jobId);
      if (SUBMITTED_STATUSES.includes(application.status)) {
        results.push({ jobId, skipped: `Already applied (${application.status})` });
        continue;
      }
      if (await QueueItem.exists({ application: application._id })) {
        results.push({ jobId, skipped: 'Already in the queue' });
        continue;
      }
      if (!application.package) await generatePackage(application.id);
      await QueueItem.create({ application: application._id, position: await nextPosition() });
      results.push({ jobId, added: true });
    } catch (err) {
      results.push({ jobId, error: err.message });
    }
  }
  return results;
}

/** Adds the best-scoring jobs that are not applied to, not hidden and not queued yet. */
export async function addBestMatches({ minScore = 65, limit = 20 } = {}) {
  const queuedApps = await QueueItem.find().distinct('application');
  const blocked = await Application.find({ $or: [{ _id: { $in: queuedApps } }, { status: { $in: SUBMITTED_STATUSES } }] }).distinct('job');
  const jobs = await Job.find({
    _id: { $nin: blocked },
    status: { $ne: 'hidden' },
    'match.status': 'scored',
    'match.score': { $gte: minScore },
  })
    .sort({ 'match.score': -1 })
    .limit(Math.min(limit, MAX_ADD))
    .select('_id')
    .lean();
  if (!jobs.length) return { results: [], message: `No new jobs scored ${minScore} or more. Run discovery on Find Jobs, or lower the minimum score.` };
  return { results: await addJobs(jobs.map((j) => j._id)) };
}

/** The queue with each item's readiness, plus the unanswered questions grouped across jobs. */
export async function listQueue() {
  const items = await QueueItem.find().sort({ position: 1 }).lean();
  const apps = await Application.find({ _id: { $in: items.map((i) => i.application) } })
    .populate('job', 'match.score match.category location source')
    .lean();
  const byId = new Map(apps.map((a) => [String(a._id), a]));
  const profile = await Profile.current();
  const tailoredById = await tailoredInfoMany(apps.map((a) => a._id), profile);

  const out = [];
  const groups = new Map();
  for (const item of items) {
    const app = byId.get(String(item.application));
    if (!app) {
      await QueueItem.deleteOne({ _id: item._id }); // its application was removed from the tracker
      continue;
    }
    const submitted = SUBMITTED_STATUSES.includes(app.status);
    const review = submitted ? null : await reviewDetails(app._id);
    const support = assistSupport(app.applyUrl);
    let readiness = 'done';
    if (!submitted) readiness = review.unanswered.length ? 'needs-answers' : review.approved ? 'approved' : 'needs-approval';
    if (!submitted && item.state === 'queued') {
      for (const q of review.unanswered) {
        const template = templateQuestion(q, app.company);
        const key = groupKey(template);
        const g = groups.get(key) ?? { question: template, itemIds: [] };
        g.itemIds.push(String(item._id));
        groups.set(key, g);
      }
    }
    out.push({
      _id: item._id,
      state: submitted && item.state !== 'skipped' ? 'done' : item.state,
      readiness,
      mode: support.supported ? 'auto' : 'manual',
      platform: support.platform,
      report: item.report,
      application: {
        _id: app._id,
        jobTitle: app.jobTitle,
        company: app.company,
        applyUrl: app.applyUrl,
        status: app.status,
        score: app.job?.match?.score,
        category: app.job?.match?.category,
        location: app.job?.location,
      },
      coverLetter: review?.coverLetter ?? '',
      answers: (review?.answers ?? []).map((a) => ({ question: a.question, answer: a.answer, needsUserInput: a.needsUserInput })),
      unanswered: review?.unanswered ?? [],
      warnings: review?.warnings ?? [],
      resumeVersion: app.resumeVersion,
      tailored: tailoredById.get(String(app._id)) ?? { exists: false },
    });
  }
  return { items: out, questions: [...groups.values()], canTailor: isDocx(profile?.resume) };
}

/**
 * One answer for a question that several queued jobs share. {company} and {jobTitle} are filled in per
 * job. The answer is also saved to the answer bank, so later applications get it too.
 */
export async function answerForAll({ question, answer }) {
  const key = groupKey(question);
  const text = String(answer ?? '').trim();
  if (!text) throw httpError(400, 'Write an answer first.');

  const profile = await Profile.current();
  const items = await QueueItem.find({ state: 'queued' }).lean();
  let updated = 0;
  for (const item of items) {
    const app = await Application.findById(item.application);
    if (!app?.package || SUBMITTED_STATUSES.includes(app.status)) continue;
    let changed = false;
    for (const a of app.package.answers) {
      if (a.answer?.trim() || groupKey(templateQuestion(a.question, app.company)) !== key) continue;
      a.answer = fillTemplate(text, { company: app.company ?? '', jobTitle: app.jobTitle ?? '', name: profile?.fullName ?? '' }) || text;
      a.basedOn = 'Your answer (apply queue)';
      a.needsUserInput = false;
      changed = true;
    }
    if (!changed) continue;
    app.package.editedAt = new Date();
    app.approvedAt = undefined; // the answers changed: approve again
    app.approvedVersion = undefined;
    if (app.status === 'Ready to Apply') app.status = 'Saved';
    await app.save();
    updated++;
  }

  if (profile) {
    const bank = (profile.writing?.answers ?? []).filter((a) => groupKey(a.question) !== key);
    profile.set('writing.answers', [...bank, { question: question.trim(), answer: text }].slice(-100));
    await profile.save();
  }
  return { updated };
}

/**
 * Makes a tailored copy of the user's .docx resume for every queued application that has none (or an
 * out-of-date one). Each becomes that application's resume version; approval is needed again.
 */
export async function tailorAll() {
  const items = await QueueItem.find({ state: 'queued' }).sort({ position: 1 }).lean();
  const profile = await Profile.current();
  if (!isDocx(profile?.resume)) {
    throw httpError(422, 'Tailoring keeps your own design, so it needs your resume as a Word (.docx) file. Upload the .docx version on the Resume page.', 'NEEDS_DOCX');
  }
  const existing = await tailoredInfoMany(items.map((i) => i.application), profile);
  const results = [];
  for (const item of items) {
    const info = existing.get(String(item.application));
    if (info?.exists && info.fresh) continue;
    try {
      const made = await makeTailoredResume(item.application);
      results.push({ itemId: item._id, tailored: true, missing: made.missing });
    } catch (err) {
      results.push({ itemId: item._id, error: err.message });
    }
  }
  return { results };
}

/** Approves the given queued applications (or every one that has all its answers). The user confirmed. */
export async function approveMany(itemIds) {
  const filter = { state: 'queued' };
  if (itemIds?.length) filter._id = { $in: itemIds };
  const items = await QueueItem.find(filter).lean();
  const results = [];
  for (const item of items) {
    try {
      const review = await reviewDetails(item.application);
      if (review.approved) continue;
      await approve(item.application, {});
      results.push({ itemId: item._id, approved: true });
    } catch (err) {
      results.push({ itemId: item._id, error: err.message });
    }
  }
  return results;
}

/**
 * Opens the next approved application. Only one form at a time: an item already open is returned
 * as it is. Auto items are filled in the assistant browser; manual items are left to the user's browser.
 */
export async function openNext() {
  const open = await QueueItem.findOne({ state: 'open' }).lean();
  if (open) return { item: open, alreadyOpen: true };

  const items = await QueueItem.find({ state: 'queued' }).sort({ position: 1 });
  for (const item of items) {
    const app = await Application.findById(item.application);
    if (!app || SUBMITTED_STATUSES.includes(app.status)) {
      item.state = 'done';
      await item.save();
      continue;
    }
    const review = await reviewDetails(app._id);
    if (!review.approved) continue; // waits for its approval; later approved ones go first

    const support = assistSupport(app.applyUrl);
    let report;
    if (support.supported) {
      try {
        report = await startAssist(String(app._id));
      } catch (err) {
        report = { opened: false, filled: [], notFilled: [], notes: [`The form could not be filled: ${err.message}. Open it yourself with the link below.`] };
      }
    } else {
      report = { opened: false, manual: true, filled: [], notFilled: [], notes: [support.reason] };
    }
    item.state = 'open';
    item.report = report;
    item.openedAt = new Date();
    await item.save();
    return { item: item.toObject() };
  }
  return { item: null, message: 'Nothing approved is waiting. Approve applications above, or add more jobs.' };
}

/** Whether the open item's page looks submitted (a hint only; the user decides). */
export async function itemStatus(itemId) {
  const item = await QueueItem.findById(itemId).lean();
  if (!item) throw httpError(404, 'Not in the queue');
  return { state: item.state, ...(await assistState(item.application)) };
}

/** The user submitted the form themselves: mark the application Applied and close its tab. */
export async function markDone(itemId) {
  const item = await QueueItem.findById(itemId);
  if (!item) throw httpError(404, 'Not in the queue');
  const app = await Application.findById(item.application);
  if (app && !SUBMITTED_STATUSES.includes(app.status)) await markApplied(app._id, {});
  item.state = 'done';
  item.finishedAt = new Date();
  await item.save();
  await closeAssist(item.application);
  return item;
}

/** Skip this one for now (the application stays in the tracker); its tab is closed. */
export async function skip(itemId) {
  const item = await QueueItem.findById(itemId);
  if (!item) throw httpError(404, 'Not in the queue');
  item.state = 'skipped';
  item.finishedAt = new Date();
  await item.save();
  await closeAssist(item.application);
  return item;
}

/** Back into the queue (after a skip, or to retry an open one). */
export async function requeue(itemId) {
  const item = await QueueItem.findById(itemId);
  if (!item) throw httpError(404, 'Not in the queue');
  await closeAssist(item.application);
  item.state = 'queued';
  item.report = undefined;
  item.position = await nextPosition();
  await item.save();
  return item;
}

export async function remove(itemId) {
  const item = await QueueItem.findByIdAndDelete(itemId);
  if (!item) throw httpError(404, 'Not in the queue');
  await closeAssist(item.application);
  return { removed: true };
}

/** Removes finished (done / skipped) items from the list. Their applications stay in the tracker. */
export async function clearFinished() {
  const { deletedCount } = await QueueItem.deleteMany({ state: { $in: ['done', 'skipped'] } });
  return { removed: deletedCount };
}
