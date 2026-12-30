// Request validation rules, one per endpoint that takes input. See utils/validate.js for the rule format.
// Limits are generous: they stop junk and oversized input, not normal use.
import { t } from '../utils/validate.js';
import { APPLICATION_STATUSES } from '../models/Application.js';
import { CONTACT_KINDS, CONTACT_STATUSES } from '../models/Contact.js';

const text = (max = 200) => t.str({ optional: true, nullable: true, max });
const textList = (max = 200, items = 100) => t.list(t.str({ max }), { optional: true, max: items });
const years = t.num({ optional: true, nullable: true, min: 0, max: 60 });

// ---------------------------------------------------------------- profile + search settings

export const profileUpdate = {
  fullName: text(),
  email: t.str({ optional: true, nullable: true, format: 'email', max: 200 }),
  phone: text(50),
  location: text(),
  // Links stay loose: resumes often hold "linkedin.com/in/x" without https://.
  links: t.obj({ linkedin: text(500), github: text(500), portfolio: text(500) }, { optional: true, nullable: true }),
  workAuthorization: text(500),
  currentTitle: text(),
  totalExperienceYears: years,
  technicalSkills: textList(),
  frameworks: textList(),
  keyResponsibilities: textList(500, 50),
  companies: t.list(t.obj({ name: text(), title: text(), startDate: text(50), endDate: text(50), summary: text(2000) }), { optional: true, max: 50 }),
  projects: t.list(t.obj({ name: text(), description: text(2000), technologies: textList() }), { optional: true, max: 50 }),
  education: t.list(t.obj({ institution: text(), degree: text(), field: text(), year: text(50) }), { optional: true, max: 20 }),
};

// Cover letter template + answer bank (free mode). Saved separately from the profile and the search settings.
export const writingUpdate = {
  coverLetterTemplate: t.str({ optional: true, nullable: true, max: 10000 }),
  answers: t.list(t.obj({ question: t.str({ min: 3, max: 500 }), answer: t.str({ max: 5000 }) }), { optional: true, max: 100 }),
};

const sources = t.obj(
  {
    remotive: t.bool({ optional: true }),
    arbeitnow: t.bool({ optional: true }),
    adzuna: t.bool({ optional: true }),
    adzunaCountry: t.str({ optional: true, enum: ['at', 'au', 'be', 'br', 'ca', 'ch', 'de', 'es', 'fr', 'gb', 'in', 'it', 'mx', 'nl', 'nz', 'pl', 'sg', 'us', 'za'] }),
    greenhouseBoards: t.list(t.str({ format: 'slug', max: 100 }), { optional: true, max: 30 }),
    leverCompanies: t.list(t.str({ format: 'slug', max: 100 }), { optional: true, max: 30 }),
    ashbyBoards: t.list(t.str({ format: 'slug', max: 100 }), { optional: true, max: 30 }),
    smartRecruitersCompanies: t.list(t.str({ format: 'slug', max: 100 }), { optional: true, max: 30 }),
    starterCompanies: t.bool({ optional: true }),
  },
  { optional: true },
);

export const preferencesUpdate = {
  desiredRoles: textList(),
  locations: textList(),
  remote: t.str({ optional: true, enum: ['any', 'remote', 'hybrid', 'onsite'] }),
  jobTypes: textList(),
  minExperience: years,
  maxExperience: years,
  expectedSalary: t.num({ optional: true, nullable: true, min: 0 }),
  currency: text(10),
  preferredTechnologies: textList(),
  noticePeriod: text(),
  sources,
};
export const preferencesCheck = {
  check: (p) =>
    p.minExperience != null && p.maxExperience != null && p.minExperience > p.maxExperience
      ? 'Minimum experience cannot be more than maximum experience'
      : null,
};

// ---------------------------------------------------------------- jobs

export const jobsQuery = {
  minScore: t.num({ min: 0, max: 100 }),
  category: t.str({ enum: ['Excellent', 'Good', 'Average', 'Poor'] }),
  recommendation: t.str({ enum: ['Apply', 'Review', 'Skip', 'none'] }),
  applicationStatus: t.str({ enum: [...APPLICATION_STATUSES, 'none'] }),
  location: t.str({ max: 200 }),
  title: t.str({ max: 200 }),
  company: t.str({ max: 200 }),
  q: t.str({ max: 200 }),
  maxExperience: t.num({ min: 0, max: 60 }),
  hidden: t.str({ enum: ['true', 'false'] }),
  sort: t.str({ enum: ['score', 'newest', 'posted'] }),
  limit: t.num({ integer: true, min: 1, max: 500 }),
};

// The import service checks the link and text itself, with specific messages; this only bounds the input.
export const importUrl = { url: t.str({ max: 2000 }) };
export const importText = { text: t.str({ max: 100000 }), url: t.str({ optional: true, nullable: true, max: 2000 }) };
export const startMatch = { includeStale: t.bool({ optional: true }) };
export const setHidden = { hidden: t.bool() };

// ---------------------------------------------------------------- applications

export const applicationsQuery = { status: t.str({ enum: APPLICATION_STATUSES }), q: t.str({ max: 200 }) };

const TRACKING_FIELDS = ['status', 'notes', 'appliedAt', 'resumeVersion'];
export const applicationUpdate = {
  status: t.str({ optional: true, enum: APPLICATION_STATUSES }),
  notes: t.str({ optional: true, max: 5000 }),
  appliedAt: t.date({ optional: true, nullable: true }),
  resumeVersion: t.str({ optional: true, max: 200 }),
};
export const applicationUpdateCheck = {
  check: (b) => (TRACKING_FIELDS.some((k) => k in b) ? null : `Send at least one of: ${TRACKING_FIELDS.join(', ')}`),
};

const question = t.str({ min: 1, max: 500 });
export const generate = { customQuestions: t.list(question, { optional: true, max: 15 }) };
export const tailoredFile = { haveSkills: t.list(t.str({ min: 1, max: 60 }), { optional: true, max: 20 }) };
export const answers = { questions: t.list(question, { min: 1, max: 15 }) };

const bullets = t.list(t.str({ max: 1000 }), { max: 20 });
export const packageUpdate = {
  professionalSummary: t.str({ optional: true, max: 5000 }),
  coverLetter: t.str({ optional: true, max: 10000 }),
  resume: t.obj(
    {
      headline: text(300),
      highlightedSkills: t.list(t.str({ max: 100 }), { optional: true, max: 50 }),
      experience: t.list(t.obj({ company: t.str({ max: 200 }), title: text(), dates: text(100), bullets }), { optional: true, max: 30 }),
      projects: t.list(t.obj({ name: t.str({ max: 200 }), bullets }), { optional: true, max: 30 }),
    },
    { optional: true, nullable: true },
  ),
  answers: t.list(
    t.obj({ question: t.str({ max: 500 }), answer: text(5000), basedOn: text(500), needsUserInput: t.bool({ optional: true }) }),
    { optional: true, max: 40 },
  ),
};

// Approve / Applied / Assist: the controllers check `confirm` themselves, with a specific message per action.
export const confirmed = { confirm: t.bool({ optional: true }), resumeVersion: t.str({ optional: true, nullable: true, max: 200 }) };

// ---------------------------------------------------------------- apply queue

const id = t.str({ format: 'objectId', max: 24 });
export const queueAdd = { jobIds: t.list(id, { min: 1, max: 50 }) };
export const queueAddBest = { minScore: t.num({ optional: true, min: 0, max: 100 }), limit: t.num({ optional: true, min: 1, max: 50 }) };
export const queueAnswer = { question: t.str({ min: 3, max: 500 }), answer: t.str({ min: 1, max: 5000 }) };
export const queueApprove = { confirm: t.bool({ optional: true }), itemIds: t.list(id, { optional: true, max: 100 }) };

// ---------------------------------------------------------------- outreach

const day = t.str({ format: 'day', max: 10 });
export const statsQuery = { day };
export const outreachDay = { day };
const message = t.str({ min: 1, max: 3000 });
const person = {
  name: text(100),
  role: text(150),
  kind: t.str({ optional: true, enum: CONTACT_KINDS }),
  email: t.str({ optional: true, nullable: true, format: 'email', max: 200 }),
  link: t.str({ optional: true, nullable: true, format: 'url', max: 500 }),
};
export const contactAdd = person;
export const contactUpdate = {
  ...person,
  status: t.str({ optional: true, enum: CONTACT_STATUSES }),
  draft: t.obj({ subject: text(300), message: t.str({ max: 3000 }) }, { optional: true, nullable: true }),
};
export const contactSent = { day, step: t.num({ integer: true, min: 0, max: 10 }), subject: text(300), message };
export const outreachSettings = { followUpDays: t.list(t.num({ integer: true, min: 1, max: 60 }), { max: 3 }), skipWeekends: t.bool() };
