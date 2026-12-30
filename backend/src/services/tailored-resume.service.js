/**
 * Tailored resume files for applications: made from the user's own .docx (see resume-docx.service.js),
 * offered as a resume version, downloaded, and uploaded by form filling when the user chose it.
 */
import Application, { SUBMITTED_STATUSES } from '../models/Application.js';
import Job from '../models/Job.js';
import Profile from '../models/Profile.js';
import TailoredResume from '../models/TailoredResume.js';
import { ensureJobAnalysis } from './job-matching.service.js';
import { tailorDocx, docxToPdf, isDocx, pdfConverter, gapsForText, isRequired } from './resume-docx.service.js';
import { extractResumeText, safeFileName } from './resume.service.js';
import { httpError } from '../utils/errors.js';

const baseName = (fileName = 'resume.docx') => fileName.replace(/\.[^.]+$/, '');

/** The resume-version label the review step shows for the tailored file. */
export const tailoredLabel = (app, doc) =>
  doc.custom ? `Your edited resume (${doc.customFileName}) for ${app.company || 'this job'}` : `Tailored ${doc.sourceFileName} for ${app.company || 'this job'}`;

// A generated copy is out of date once a newer resume is uploaded; the user's own edited file never is.
const isFresh = (doc, profile) =>
  Boolean(doc?.custom) ||
  Boolean(doc && profile?.resume?.uploadedAt && doc.sourceUploadedAt && doc.sourceUploadedAt.getTime() === new Date(profile.resume.uploadedAt).getTime());

/** Reads the file again for the skills it shows, so an older answer never stays on the screen. */
async function refreshGaps(app, doc) {
  const job = await Job.findById(app.job);
  const buffer = [doc.docx, doc.pdf].map((b) => b && Buffer.from(b.buffer ?? b)).find((b) => b?.length);
  if (!buffer || !(job?.description?.length >= 100)) return;
  try {
    const text = await extractResumeText({ buffer, originalname: doc.docx ? 'resume.docx' : 'resume.pdf' });
    const { matched, missing } = gapsForText(text, { job, analysis: await ensureJobAnalysis(job) });
    if (String([matched, missing]) === String([doc.matched, doc.missing])) return;
    Object.assign(doc, { matched, missing });
    await TailoredResume.updateOne({ _id: doc._id }, { $set: { matched, missing } }, { timestamps: false });
  } catch (err) {
    console.warn(`[resume] kept the saved skill list: ${err.message}`);
  }
}

/** Before a file is made: what the normal resume shows and misses for this job. */
async function normalGaps(app, profile) {
  const job = await Job.findById(app.job);
  if (!profile?.resume?.text || !(job?.description?.length >= 100)) return {};
  try {
    return gapsForText(profile.resume.text, { job, analysis: await ensureJobAnalysis(job) });
  } catch (err) {
    console.warn(`[resume] could not compare the resume with the job: ${err.message}`);
    return {};
  }
}

/** What the screens show about an application's tailored file (never the file itself). */
export async function tailoredInfo(app, profile) {
  const doc = await TailoredResume.findOne({ application: app._id }).select('+pdf +docx').lean();
  const base = { canMake: isDocx(profile?.resume), pdfAvailable: Boolean(pdfConverter()) };
  if (!base.canMake) base.reason = 'To keep your design exactly, upload the Word (.docx) version of your resume on the Resume page.';
  if (!doc) return { ...base, exists: false, ...(await normalGaps(app, profile)) };
  await refreshGaps(app, doc);
  return {
    ...base,
    exists: true,
    custom: Boolean(doc.custom),
    fileName: doc.custom ? doc.customFileName : doc.sourceFileName,
    fresh: isFresh(doc, profile),
    label: tailoredLabel(app, doc),
    changes: doc.changes,
    matched: doc.matched,
    missing: doc.missing,
    added: (doc.added ?? []).filter((a) => doc.matched.includes(a.skill)),
    hasPdf: Boolean(doc.pdf?.length),
    hasDocx: Boolean(doc.docx?.length),
    madeAt: doc.updatedAt,
  };
}

/** Infos for many applications at once (queue list), without loading any file. */
export async function tailoredInfoMany(appIds, profile) {
  const docs = await TailoredResume.find({ application: { $in: appIds } }).select('application sourceUploadedAt changes missing custom').lean();
  return new Map(docs.map((d) => [String(d.application), { exists: true, custom: Boolean(d.custom), fresh: isFresh(d, profile), changes: d.changes.length, missing: d.missing }]));
}

/**
 * Makes (or remakes) the tailored file for one application. Changing it withdraws an earlier approval.
 * `haveSkills`: missing skills the user just said they have. They are kept in the profile, so other jobs know too.
 * If the user uploaded an edited file for this job, they are added to that file and the rest stays as it is.
 */
export async function makeTailoredResume(appId, haveSkills = []) {
  const app = await Application.findById(appId);
  if (!app) throw httpError(404, 'Application not found');
  if (SUBMITTED_STATUSES.includes(app.status)) throw httpError(409, 'This application was already submitted.');
  const [job, profile] = await Promise.all([Job.findById(app.job), Profile.current(true)]);
  if (!job) throw httpError(404, 'The job for this application no longer exists');
  const edited = haveSkills.length ? await TailoredResume.findOne({ application: app._id, custom: true }).select('+docx') : null;
  if (edited && !edited.docx?.length) throw httpError(422, 'A PDF cannot be changed here. Add the skill in your own file, then upload it again.', 'NEEDS_DOCX');
  if (!profile?.resume?.file?.length) throw httpError(400, 'Upload your resume first');
  if (!edited && !isDocx(profile.resume)) {
    throw httpError(422, 'Tailoring keeps your own design, so it needs your resume as a Word (.docx) file. Upload the .docx version on the Resume page.', 'NEEDS_DOCX');
  }
  if (!job.description || job.description.length < 100) throw httpError(422, 'This job has almost no description, so there is nothing to tailor to.');

  const analysis = await ensureJobAnalysis(job);
  const unknown = haveSkills.find((s) => !isRequired(s, { job, analysis }));
  if (unknown) throw httpError(400, `This job does not ask for ${unknown}.`);
  const iHave = [...(profile.technicalSkills ?? []), ...(profile.frameworks ?? []), ...haveSkills];
  const result = await tailorDocx(edited?.docx ?? profile.resume.file, { job, analysis, iHave, reorder: !edited });
  if (haveSkills.length) await Profile.updateOne({ _id: profile._id }, { $addToSet: { technicalSkills: { $each: haveSkills }, addedSkills: { $each: haveSkills } } });
  const pdf = await docxToPdf(result.buffer);
  const doc = await TailoredResume.findOneAndUpdate(
    { application: app._id },
    {
      $set: {
        ...(edited ? {} : { sourceFileName: profile.resume.fileName, sourceUploadedAt: profile.resume.uploadedAt, custom: false }),
        docx: result.buffer,
        ...(pdf ? { pdf } : {}),
        changes: result.changes.length ? result.changes : ['Already in the best order for this job: nothing moved.'],
        added: [...(edited?.added ?? []).map(({ skill, line }) => ({ skill, line })), ...result.added],
        matched: result.matched,
        missing: result.missing,
      },
      $unset: { ...(edited ? {} : { customFileName: 1 }), ...(pdf ? {} : { pdf: 1 }) },
    },
    { upsert: true, returnDocument: 'after' },
  );

  // The tailored file becomes the version to send; the user can still pick the original in the review step.
  app.resumeVersion = tailoredLabel(app, doc);
  app.approvedAt = undefined;
  app.approvedVersion = undefined;
  if (app.status === 'Ready to Apply') app.status = 'Saved';
  await app.save();
  return tailoredInfo(app, profile);
}

/** The file to download. `format`: docx | pdf. */
export async function tailoredDownload(appId, format) {
  const app = await Application.findById(appId);
  const doc = app && (await TailoredResume.findOne({ application: appId }).select('+docx +pdf'));
  if (!doc) throw httpError(404, 'No tailored resume for this application yet.');
  const buffer = format === 'pdf' ? doc.pdf : doc.docx;
  if (!buffer?.length) throw httpError(404, format === 'pdf' ? 'No PDF version of this resume.' : 'No .docx version of this resume.');
  return {
    buffer,
    fileName: `${baseName(doc.custom ? doc.customFileName : doc.sourceFileName)}.${format === 'pdf' ? 'pdf' : 'docx'}`,
    mimeType: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
}

/**
 * For form filling: the tailored file when the user chose it and it is up to date (PDF if there is one).
 * Same file name as the original, so recruiters see a normal resume name.
 */
export async function tailoredUpload(app, profile) {
  const doc = await TailoredResume.findOne({ application: app._id }).select('+docx +pdf');
  if (!doc || app.resumeVersion !== tailoredLabel(app, doc)) return { use: false };
  if (!isFresh(doc, profile)) return { use: false, stale: true };
  const pdf = doc.pdf?.length;
  return {
    use: true,
    file: {
      name: `${baseName(doc.custom ? doc.customFileName : doc.sourceFileName)}.${pdf ? 'pdf' : 'docx'}`,
      mimeType: pdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: pdf ? doc.pdf : doc.docx,
    },
  };
}

/**
 * The user's own edited resume (e.g. the tailored .docx they changed in Word), for THIS application only.
 * The profile resume is not touched. Replaces any generated copy; approval is needed again.
 */
export async function uploadEditedResume(appId, file) {
  const app = await Application.findById(appId);
  if (!app) throw httpError(404, 'Application not found');
  if (SUBMITTED_STATUSES.includes(app.status)) throw httpError(409, 'This application was already submitted.');
  if (!file) throw httpError(400, 'Choose a PDF or DOCX file.');
  const text = await extractResumeText(file); // also checks it really is a readable PDF / DOCX
  const job = await Job.findById(app.job);
  const analysis = job?.description?.length >= 100 ? await ensureJobAnalysis(job) : {};
  const gaps = job ? gapsForText(text, { job, analysis }) : { matched: [], missing: [] };
  const name = safeFileName(file.originalname);
  const isPdf = name.toLowerCase().endsWith('.pdf') || file.buffer.subarray(0, 1024).includes('%PDF-');

  const doc = await TailoredResume.findOneAndUpdate(
    { application: app._id },
    {
      $set: {
        custom: true,
        customFileName: name,
        ...(isPdf ? { pdf: file.buffer } : { docx: file.buffer }),
        changes: ['Your own edited file, uploaded for this job only. Your profile resume is unchanged.'],
        added: [],
        matched: gaps.matched,
        missing: gaps.missing,
      },
      $unset: isPdf ? { docx: 1 } : { pdf: 1 },
    },
    { upsert: true, returnDocument: 'after' },
  );
  app.resumeVersion = tailoredLabel(app, doc);
  app.approvedAt = undefined;
  app.approvedVersion = undefined;
  if (app.status === 'Ready to Apply') app.status = 'Saved';
  await app.save();
  return tailoredInfo(app, await Profile.current());
}

/** Stops using a tailored / edited file for this application: the original resume is sent again. */
export async function removeTailored(appId) {
  const app = await Application.findById(appId);
  if (!app) throw httpError(404, 'Application not found');
  if (SUBMITTED_STATUSES.includes(app.status)) throw httpError(409, 'This application was already submitted.');
  await TailoredResume.deleteOne({ application: app._id });
  if (!app.resumeVersion?.startsWith('Original')) app.resumeVersion = undefined;
  app.approvedAt = undefined;
  app.approvedVersion = undefined;
  if (app.status === 'Ready to Apply') app.status = 'Saved';
  await app.save();
  return tailoredInfo(app, await Profile.current());
}

/** Removing an application's tailored file (when the application goes). */
export const dropTailored = (appId) => TailoredResume.deleteOne({ application: appId });
