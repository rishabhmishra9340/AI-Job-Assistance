import mongoose from 'mongoose';
import { tenantPlugin } from '../demo/tenant.js';

const { Schema } = mongoose;

const companySchema = new Schema(
  { name: String, title: String, startDate: String, endDate: String, summary: String },
  { _id: false },
);

const projectSchema = new Schema(
  { name: String, description: String, technologies: [String] },
  { _id: false },
);

const educationSchema = new Schema(
  { institution: String, degree: String, field: String, year: String },
  { _id: false },
);

const sourcesSchema = new Schema(
  {
    remotive: { type: Boolean, default: true }, // remote jobs, public API
    arbeitnow: { type: Boolean, default: false }, // mostly Europe/Germany, public API
    adzuna: { type: Boolean, default: false }, // needs ADZUNA_APP_ID / ADZUNA_APP_KEY
    adzunaCountry: { type: String, default: 'in' },
    greenhouseBoards: [String], // company board tokens, e.g. "stripe"
    leverCompanies: [String], // company slugs, e.g. "palantir"
    ashbyBoards: [String], // jobs.ashbyhq.com/<board>
    smartRecruitersCompanies: [String], // jobs.smartrecruiters.com/<company>
    starterCompanies: { type: Boolean, default: false }, // the built-in list in data/company-boards.js
  },
  { _id: false },
);

// Job search settings (Module 2). Also used as context when matching (Module 3).
const preferencesSchema = new Schema(
  {
    desiredRoles: [String], // target job titles
    locations: [String],
    remote: { type: String, enum: ['any', 'remote', 'hybrid', 'onsite'], default: 'any' },
    jobTypes: [String], // full-time, contract, ...
    minExperience: Number,
    maxExperience: Number,
    expectedSalary: Number, // yearly
    currency: { type: String, default: 'USD' },
    preferredTechnologies: [String],
    noticePeriod: String,
    sources: { type: sourcesSchema, default: () => ({}) },
  },
  { _id: false },
);

// Free mode's writing material: your cover letter template and saved answers to common form questions.
const writingSchema = new Schema(
  {
    coverLetterTemplate: String, // empty = the built-in template
    answers: [{ _id: false, question: String, answer: String }],
  },
  { _id: false },
);

// Personal tool: a single profile document. The latest one is "the" profile.
const profileSchema = new Schema(
  {
    fullName: String,
    email: String,
    phone: String,
    location: String, // where the candidate lives now
    links: { linkedin: String, github: String, portfolio: String },
    workAuthorization: String, // entered by the user; never guessed
    currentTitle: String,
    totalExperienceYears: Number,
    technicalSkills: [String],
    addedSkills: [String], // skills the user confirmed on a job; kept when a new resume is uploaded
    frameworks: [String],
    companies: [companySchema],
    projects: [projectSchema],
    education: [educationSchema],
    keyResponsibilities: [String],
    preferences: { type: preferencesSchema, default: () => ({}) },
    writing: { type: writingSchema, default: () => ({}) },
    outreach: { followUpDays: { type: [Number], default: undefined }, skipWeekends: Boolean }, // empty = the defaults in outreach.service.js
    resume: {
      fileName: String,
      mimeType: String,
      text: String, // raw extracted text, used for matching and application drafts
      file: { type: Buffer, select: false }, // the original file, uploaded as-is to application forms
      uploadedAt: Date,
    },
  },
  { timestamps: true },
);

// API responses never carry the resume itself: not the file, and not its full text (the screens only show
// the file name). Server code still reads both straight from the document.
profileSchema.set('toJSON', {
  transform: (_doc, ret) => {
    if (ret.resume) {
      delete ret.resume.file;
      delete ret.resume.text;
    }
    return ret;
  },
});

/** The current profile (single-user tool: the most recently saved one). `withFile` adds the resume file. */
profileSchema.statics.current = function current(withFile = false) {
  return this.findOne().sort({ updatedAt: -1 }).select(withFile ? '+resume.file' : '');
};

profileSchema.plugin(tenantPlugin);

export default mongoose.model('Profile', profileSchema);
