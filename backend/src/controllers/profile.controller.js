import Profile from '../models/Profile.js';
import { extractResumeText, safeFileName } from '../services/resume.service.js';
import { analyzeResume } from '../services/ai.service.js';
import { DEFAULT_COVER_LETTER, PLACEHOLDERS } from '../services/free-ai.service.js';
import { suggestSearchSettings } from '../services/search-suggest.service.js';
import { httpError } from '../utils/errors.js';


// Fields the user may edit by hand. Anything else in the body is ignored.
const EDITABLE = [
  'fullName', 'email', 'phone', 'location', 'links', 'workAuthorization', 'currentTitle', 'totalExperienceYears',
  'technicalSkills', 'frameworks', 'companies', 'projects', 'education', 'keyResponsibilities',
];

export async function getProfile(_req, res) {
  res.json(await Profile.current());
}

export async function uploadResume(req, res) {
  if (!req.file) throw httpError(400, 'Attach a file in the "resume" field');
  const text = await extractResumeText(req.file);
  const extracted = await analyzeResume(text);

  // Re-uploading replaces the extracted fields but keeps preferences, hand-entered work authorization
  // and the skills the user confirmed for a job.
  const profile = (await Profile.current()) ?? new Profile();
  const listed = new Set(profile.technicalSkills);
  const added = (profile.addedSkills ?? []).filter((s) => listed.has(s)); // not the ones removed on My profile
  profile.set({ ...extracted, technicalSkills: [...new Set([...extracted.technicalSkills, ...added])], addedSkills: added });
  profile.resume = { fileName: safeFileName(req.file.originalname), mimeType: req.file.mimetype, text, file: req.file.buffer, uploadedAt: new Date() };
  await profile.save();
  res.status(201).json(await Profile.current());
}

export async function updateProfile(req, res) {
  const profile = await Profile.current();
  if (!profile) throw httpError(404, 'Upload a resume first');
  for (const key of EDITABLE) if (key in req.body) profile.set(key, req.body[key]);
  await profile.save();
  res.json(profile);
}

// Job search settings live on the profile; saved separately so the two screens never overwrite each other.
// Free mode's cover letter template and answer bank. An empty template means "use the built-in one".
export async function updateWriting(req, res) {
  const profile = await Profile.current();
  if (!profile) throw httpError(404, 'Upload a resume first');
  if ('coverLetterTemplate' in req.body) profile.set('writing.coverLetterTemplate', req.body.coverLetterTemplate ?? '');
  if ('answers' in req.body) profile.set('writing.answers', req.body.answers.filter((a) => a.question.trim()));
  await profile.save();
  res.json(profile);
}

// The built-in template and the {placeholders} a template may use, for the Settings editor.
export function writingDefaults(_req, res) {
  res.json({ coverLetterTemplate: DEFAULT_COVER_LETTER, placeholders: PLACEHOLDERS });
}

// Search settings suggested from the resume (fills the form; the user still saves).
export async function searchSuggestions(_req, res) {
  const profile = await Profile.current();
  if (!profile) throw httpError(404, 'Upload a resume first');
  res.json(suggestSearchSettings(profile));
}

export async function updatePreferences(req, res) {
  const profile = await Profile.current();
  if (!profile) throw httpError(404, 'Upload a resume first');
  profile.preferences = req.body ?? {};
  await profile.save();
  res.json(profile);
}
