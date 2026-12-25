import Application, { SUBMITTED_STATUSES, APPLICATION_STATUSES } from '../models/Application.js';
import Job from '../models/Job.js';
import Profile from '../models/Profile.js';
import { MODEL, generateCoverLetterAndAnswers, answerApplicationQuestions, tailorResume } from './ai.service.js';
import { answerFromBank } from './free-ai.service.js';
import { ensureJobAnalysis } from './job-matching.service.js';
import { tailoredInfo } from './tailored-resume.service.js';
import { normalizeUrl } from '../utils/url.js';
import { httpError } from '../utils/errors.js';

// ---------------------------------------------------------------- apply links

/** Direct application form when known (older jobs predate `applyUrl`), else the posting itself. */
export function applyUrlFor(job) {
  if (job.applyUrl) return job.applyUrl;
  const [board, id] = (job.sourceJobId ?? '').split(':');
  if (job.source === 'greenhouse' && id) return `https://job-boards.greenhouse.io/${board}/jobs/${id}`;
  if (job.source === 'lever' && job.url?.startsWith('https://jobs.lever.co/')) return `${job.url.replace(/\/$/, '')}/apply`;
  return job.url?.startsWith('manual://') ? '' : job.url;
}

// ---------------------------------------------------------------- tracker (Module 6)

/** Returns the job's application, creating it (status Saved) if needed. Never creates a duplicate. */
export async function ensureApplication(jobId) {
  const job = await Job.findById(jobId);
  if (!job) throw httpError(404, 'Job not found');

  const existing = await Application.findOne({ job: job._id });
  if (existing) return { application: existing, created: false };

  let normalizedUrl;
  try {
    normalizedUrl = normalizeUrl(job.url);
  } catch {
    /* pasted jobs may have no real URL */
  }
  if (normalizedUrl) {
    const sameUrl = await Application.findOne({ normalizedUrl });
    if (sameUrl) return { application: sameUrl, created: false };
  }

  try {
    const application = await Application.create({
      job: job._id,
      normalizedUrl,
      jobTitle: job.title,
      company: job.company,
      jobUrl: job.url,
      applyUrl: applyUrlFor(job),
    });
    return { application, created: true };
  } catch (err) {
    if (err.code === 11000) return { application: await Application.findOne({ job: job._id }), created: false };
    throw err;
  }
}

export async function getApplication(id) {
  const application = await Application.findById(id).populate('job', '-description');
  if (!application) throw httpError(404, 'Application not found');
  return application;
}

/** Manual tracker edits: status and notes. */
export async function updateTracking(id, { status, notes, appliedAt, resumeVersion }) {
  const app = await Application.findById(id);
  if (!app) throw httpError(404, 'Application not found');
  if (status !== undefined) {
    if (!APPLICATION_STATUSES.includes(status)) throw httpError(400, `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`);
    app.status = status;
  }
  if (notes !== undefined) app.notes = String(notes);
  if (appliedAt !== undefined) app.appliedAt = appliedAt ? new Date(appliedAt) : undefined;
  if (resumeVersion !== undefined) app.resumeVersion = String(resumeVersion);
  return app.save();
}

/** The user says they submitted it. Blocks a second "Applied" for the same job. */
export async function markApplied(id, { resumeVersion }) {
  const app = await Application.findById(id);
  if (!app) throw httpError(404, 'Application not found');
  if (SUBMITTED_STATUSES.includes(app.status)) {
    const when = app.appliedAt ? ` on ${app.appliedAt.toDateString()}` : '';
    throw httpError(409, `You already applied to this job${when} (status: ${app.status}).`);
  }
  app.status = 'Applied';
  app.appliedAt = new Date();
  app.resumeVersion = resumeVersion || app.resumeVersion || resumeVersionOptions(app, await Profile.current())[0];
  return app.save();
}

export function resumeVersionOptions(app, profile) {
  const options = [`Original resume (${profile?.resume?.fileName ?? 'uploaded file'})`];
  // A tailored version exists only once the user asked for one (older packages always had one).
  if (app.package?.resume?.experience?.length || app.package?.resume?.headline) options.push(`Tailored v${app.package.version} for ${app.company || 'this job'}`);
  return options;
}

// ---------------------------------------------------------------- fabrication checks

const norm = (s = '') => s.toLowerCase().replace(/\.js\b/g, '').replace(/[^a-z0-9+#]/g, '');
const fuzzyEq = (a, b) => {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  // Partial match ("Acme Corp" vs "ACME Corporation") only for names long enough to be distinctive.
  return Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x));
};

/**
 * Ground truth the model may draw on: the profile and the resume text. `context` (the job's title and
 * company) only stops their own numbers, like "Web3" or "3M", being flagged.
 */
/** A bare number ("15") means days. */
const noticeOf = ({ noticePeriod: n }) => (/^\d+$/.test(n?.trim() ?? '') ? `${n.trim()} days` : n);

function sourceFacts(profile, context = '') {
  const skills = [
    ...(profile.technicalSkills ?? []),
    ...(profile.frameworks ?? []),
    ...(profile.projects ?? []).flatMap((p) => p.technologies ?? []),
  ];
  // Only real profile content: no ids or timestamps, whose digits would hide invented numbers.
  const p = profile.preferences ?? {};
  const facts = {
    years: profile.totalExperienceYears,
    companies: profile.companies,
    projects: profile.projects,
    education: profile.education,
    responsibilities: profile.keyResponsibilities,
    salary: p.expectedSalary,
    notice: noticeOf(p),
  };
  const text = [profile.resume?.text ?? '', JSON.stringify(facts), profile.workAuthorization ?? '', profile.location ?? '', context].join('\n').toLowerCase();
  return { skills, text };
}

// Numbers, percentages, money and multipliers: "40%", "3x", "$2M", "10,000", "5 years".
const NUMBER_RX = /[$€£₹]?\d[\d,.]*\s*(?:%|x\b|k\b|m\b|million|billion|\+)?/gi;

function unverifiedNumbers(text, facts) {
  const found = new Set();
  for (const m of text.matchAll(NUMBER_RX)) {
    const bare = m[0].replace(/[^\d.]/g, '').replace(/\.$/, '').replace(/\.0+$/, '');
    if (!bare) continue;
    // Whole-number match, ignoring thousands separators in the source ("10,000" == "10000").
    const rx = new RegExp(`(^|[^\\d.])${bare.replace('.', '\\.')}(?![\\d])`);
    if (!rx.test(facts.text.replace(/(\d),(\d{3})/g, '$1$2'))) found.add(m[0].trim());
  }
  return [...found];
}

/** Removes or flags anything in the draft the profile does not support. Returns warnings. */
export function enforceFacts(draft, profile, job) {
  // Only the job's own name: numbers inside questions ("a team of 10?") must still be checked.
  const context = [job?.title, job?.company].filter(Boolean).join('\n');
  const facts = sourceFacts(profile, context);
  const warnings = [];

  if (draft.resume) checkResume(draft.resume, profile, facts, warnings);

  // Numbers that appear nowhere in the resume/profile are flagged for the user to check.
  const places = [
    ['professional summary', draft.professionalSummary],
    ['cover letter', draft.coverLetter],
    ...(draft.resume?.experience ?? []).map((e) => [`${e.company} bullets`, e.bullets.join(' ')]),
    ...(draft.resume?.projects ?? []).map((p) => [`${p.name} bullets`, p.bullets.join(' ')]),
    ...(draft.answers ?? []).map((a) => [`answer to "${a.question}"`, a.answer]),
  ];
  for (const [where, text] of places) {
    for (const n of unverifiedNumbers(text ?? '', facts)) warnings.push(`Check "${n}" in the ${where}: it is not in your resume.`);
  }
  return warnings;
}

/** Tailored resume: skills, employers and projects must exist in the profile; titles and dates come from it. */
function checkResume(resume, profile, facts, warnings) {
  // Skills: only ones the profile or resume shows.
  const keptSkills = [];
  for (const s of resume.highlightedSkills) {
    const known = facts.skills.some((k) => fuzzyEq(k, s)) || facts.text.includes(s.toLowerCase());
    if (known) keptSkills.push(s);
    else warnings.push(`Removed skill "${s}": it is not in your profile or resume.`);
  }
  resume.highlightedSkills = keptSkills;

  // Experience: must map to a real employer; title and dates always come from the profile.
  const companies = profile.companies ?? [];
  resume.experience = resume.experience.flatMap((e) => {
    const real = companies.find((c) => fuzzyEq(c.name, e.company));
    if (!real) {
      warnings.push(`Removed experience at "${e.company}": no such employer in your profile.`);
      return [];
    }
    return [{ company: real.name, title: real.title, dates: [real.startDate, real.endDate].filter(Boolean).join(' – '), bullets: e.bullets }];
  });

  // Projects: must exist in the profile.
  const projects = profile.projects ?? [];
  resume.projects = resume.projects.flatMap((p) => {
    const real = projects.find((x) => fuzzyEq(x.name, p.name));
    if (!real) {
      warnings.push(`Removed project "${p.name}": not in your profile.`);
      return [];
    }
    return [{ name: real.name, bullets: p.bullets }];
  });
}

// ---------------------------------------------------------------- generation (Module 5)

/** Questions answered straight from saved data. Claude never answers these. */
function factAnswers(profile, job) {
  const p = profile.preferences ?? {};
  const bank = profile.writing?.answers ?? [];
  const values = { company: job?.company ?? '', jobTitle: job?.title ?? '', name: profile.fullName ?? '' };
  const where = [profile.location, p.remote && p.remote !== 'any' ? `prefers ${p.remote}` : '', p.locations?.length ? `open to ${p.locations.join(', ')}` : '']
    .filter(Boolean)
    .join('; ');
  const fact = (question, value, basedOn) => {
    // Not in the profile or settings: an answer you saved once (e.g. from the apply queue) still counts.
    const saved = value ? '' : answerFromBank(question, bank, values, job?.company);
    return {
      question,
      answer: value ? String(value) : saved,
      basedOn: value ? basedOn : saved ? 'Your answer bank' : '',
      needsUserInput: !value && !saved,
    };
  };
  return [
    fact('How many years of professional experience do you have?', profile.totalExperienceYears ? `${profile.totalExperienceYears} years` : '', 'Profile: total experience'),
    fact('What is your notice period / earliest start date?', noticeOf(p), 'Search settings: notice period'),
    fact('What are your salary expectations?', p.expectedSalary ? `${p.expectedSalary.toLocaleString()} ${p.currency || ''} per year`.trim() : '', 'Search settings: expected salary'),
    fact('Are you authorized to work in this location? Do you need visa sponsorship?', profile.workAuthorization, 'Profile: work authorization'),
    fact('Where are you located, and are you open to relocation?', where, 'Profile location and search settings'),
  ];
}

const NARRATIVE_QUESTIONS = (company) => [
  'Tell us about yourself.',
  'Why are you interested in this role?',
  `Why do you want to work at ${company || 'our company'}?`,
  'Describe a relevant project or achievement.',
];

/** Loads what every writing step needs and checks it is allowed. */
async function loadForWriting(id) {
  const app = await Application.findById(id);
  if (!app) throw httpError(404, 'Application not found');
  if (SUBMITTED_STATUSES.includes(app.status)) throw httpError(409, 'This application was already submitted.');
  const [job, profile] = await Promise.all([Job.findById(app.job), Profile.current()]);
  if (!job) throw httpError(404, 'The job for this application no longer exists');
  if (!profile?.resume?.text) throw httpError(400, 'Upload your resume first');
  if (!job.description || job.description.length < 100) {
    throw httpError(422, 'This job has almost no description. Add it again with "Paste job text" to prepare an application.');
  }
  return { app, job, profile };
}

/** Anything new needs a fresh approval before it can be used. */
function withdrawApproval(app) {
  app.approvedAt = undefined;
  app.approvedVersion = undefined;
  if (app.status === 'Ready to Apply') app.status = 'Saved';
}

const cleanQuestions = (questions) => [...new Set((questions ?? []).map((q) => String(q).trim()).filter(Boolean))].slice(0, 15);

/**
 * Summary, cover letter and answers: one Claude call (plus one job analysis, only if the job has none cached).
 * An existing tailored resume is kept; it is only regenerated on request.
 */
export async function generatePackage(id, { customQuestions = [] } = {}) {
  const { app, job, profile } = await loadForWriting(id);
  const analysis = await ensureJobAnalysis(job);
  const custom = cleanQuestions(customQuestions);
  const questions = [...NARRATIVE_QUESTIONS(job.company), ...custom];

  const materials = await generateCoverLetterAndAnswers({ job, analysis, profile, questions });
  const draft = { ...materials, answers: [...factAnswers(profile, job), ...materials.answers] };
  const warnings = enforceFacts(draft, profile, job);

  const previous = app.package?.toObject?.() ?? {};
  app.package = {
    ...draft,
    analysis: { keyRequirements: analysis.keyRequirements, niceToHaves: analysis.preferredSkills, responsibilities: analysis.responsibilities },
    resume: previous.resume,
    resumeWarnings: previous.resumeWarnings,
    resumeGeneratedAt: previous.resumeGeneratedAt,
    warnings,
    customQuestions: custom,
    version: (previous.version ?? 0) + 1,
    model: MODEL,
    profileVersion: profile.updatedAt.toISOString(),
    generatedAt: new Date(),
  };
  withdrawApproval(app);
  return app.save();
}

/** Answers extra form questions only: no new cover letter. Questions already answered cost nothing. */
export async function answerQuestions(id, { questions = [] } = {}) {
  const { app, job, profile } = await loadForWriting(id);
  if (!app.package) throw httpError(409, 'Draft the application first.');
  const asked = new Set((app.package.answers ?? []).map((a) => a.question.trim().toLowerCase()));
  const fresh = cleanQuestions(questions).filter((q) => !asked.has(q.toLowerCase()));
  if (!fresh.length) return app; // nothing new: no Claude call

  const analysis = await ensureJobAnalysis(job);
  const answers = await answerApplicationQuestions({ job, analysis, profile, questions: fresh });
  app.package.answers.push(...answers);
  app.package.customQuestions = cleanQuestions([...(app.package.customQuestions ?? []), ...fresh]);
  app.package.warnings.push(...enforceFacts({ answers }, profile, job));
  app.package.editedAt = new Date();
  withdrawApproval(app);
  return app.save();
}

/** A job-specific resume version, generated only when the user asks for it. */
export async function tailorResumeForApplication(id) {
  const { app, job, profile } = await loadForWriting(id);
  if (!app.package) throw httpError(409, 'Draft the application first.');
  const analysis = await ensureJobAnalysis(job);
  const resume = await tailorResume({ job, analysis, profile });
  app.package.resumeWarnings = enforceFacts({ resume }, profile, job);
  app.package.resume = resume;
  app.package.resumeGeneratedAt = new Date();
  withdrawApproval(app);
  return app.save();
}

/** User edits to the generated materials. Any edit withdraws an earlier approval. */
export async function updatePackage(id, edits) {
  const app = await Application.findById(id);
  if (!app?.package) throw httpError(404, 'Generate the application first');
  if (SUBMITTED_STATUSES.includes(app.status)) throw httpError(409, 'This application was already submitted.');
  for (const key of ['professionalSummary', 'coverLetter', 'resume', 'answers']) {
    if (key in edits) app.package[key] = edits[key];
  }
  app.package.editedAt = new Date();
  withdrawApproval(app);
  return app.save();
}

// ---------------------------------------------------------------- final review + approval

/** The tailored .docx copy (your own design) is offered first when it is up to date. */
async function withTailoredFile(options, app, profile) {
  const info = await tailoredInfo(app, profile);
  return info.exists && info.fresh ? [info.label, ...options] : options;
}

/** Everything the user will send, in one place, shown before anything is submitted. */
export async function reviewDetails(id) {
  const app = await getApplication(id);
  const profile = await Profile.current();
  if (!profile) throw httpError(400, 'Upload your resume first');
  const pkg = app.package;
  const unanswered = (pkg?.answers ?? []).filter((a) => a.needsUserInput && !a.answer?.trim()).map((a) => a.question);
  return {
    applicant: {
      fullName: profile.fullName,
      email: profile.email,
      phone: profile.phone,
      location: profile.location,
      links: profile.links ?? {},
      workAuthorization: profile.workAuthorization,
    },
    job: { title: app.jobTitle, company: app.company, url: app.jobUrl, applyUrl: app.applyUrl },
    resumeVersions: await withTailoredFile(resumeVersionOptions(app, profile), app, profile),
    resumeFile: profile.resume?.fileName,
    coverLetter: pkg?.coverLetter ?? '',
    answers: pkg?.answers ?? [],
    unanswered,
    warnings: [...(pkg?.warnings ?? []), ...(pkg?.resumeWarnings ?? [])],
    approved: Boolean(app.approvedAt) && app.approvedVersion === (pkg?.version ?? 0),
  };
}

export async function approve(id, { resumeVersion }) {
  const review = await reviewDetails(id);
  if (!review.applicant.fullName || !review.applicant.email) throw httpError(400, 'Add your name and email to your profile first.');
  if (review.unanswered.length) {
    throw httpError(400, `Answer these first (your profile can't): ${review.unanswered.join(' · ')}`);
  }
  const app = await Application.findById(id);
  if (SUBMITTED_STATUSES.includes(app.status)) throw httpError(409, 'This application was already submitted.');
  app.approvedAt = new Date();
  app.approvedVersion = app.package?.version ?? 0;
  app.resumeVersion = resumeVersion || app.resumeVersion || review.resumeVersions[0];
  app.status = 'Ready to Apply';
  return app.save();
}
