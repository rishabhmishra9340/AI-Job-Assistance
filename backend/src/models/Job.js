import mongoose from 'mongoose';
import { tenantPlugin, uniqueIndex } from '../demo/tenant.js';

const { Schema } = mongoose;

const dimension = { score: Number, reason: String };

const matchSchema = new Schema(
  {
    status: { type: String, enum: ['scored', 'filtered', 'error'] },
    score: Number, // 0-100, computed on the server from the dimension scores
    category: { type: String, enum: ['Excellent', 'Good', 'Average', 'Poor'] },
    recommendation: { type: String, enum: ['Apply', 'Review', 'Skip'] },
    matchingSkills: [String],
    missingSkills: [String], // required by the job, absent from the profile
    missingPreferredSkills: [String], // nice-to-have, absent from the profile
    experienceCompatibility: String, // e.g. "Within range: needs 3-5 yrs, candidate has 4"
    explanation: String,
    hardBlockers: [String],
    dimensions: {
      skills: dimension,
      experience: { ...dimension, fit: String, jobRequirement: String },
      title: dimension,
      location: { ...dimension, fit: String },
    },
    profileVersion: String, // profile.updatedAt at scoring time; differs => stale
    model: String,
    error: String,
    scoredAt: Date,
  },
  { _id: false },
);

// Claude's reading of the posting, cached so the same job is never analysed twice.
// descriptionHash ties it to the text it came from: a changed description invalidates it.
const analysisSchema = new Schema(
  {
    requiredSkills: [String],
    preferredSkills: [String],
    experienceRequirement: String,
    keyRequirements: [String],
    responsibilities: [String],
    descriptionHash: String,
    model: String,
    analyzedAt: Date,
  },
  { _id: false },
);

const jobSchema = new Schema(
  {
    title: { type: String, required: true },
    company: { type: String, default: '' },
    location: { type: String, default: '' },
    workMode: { type: String, enum: ['remote', 'hybrid', 'onsite', 'unknown'], default: 'unknown' },
    experience: { min: Number, max: Number, text: String },
    salary: { min: Number, max: Number, currency: String, period: String, text: String },
    description: { type: String, default: '' },
    requiredSkills: [String],
    jobType: String,

    source: { type: String, required: true }, // remotive | arbeitnow | greenhouse | lever | adzuna | url | manual
    sourceLabel: String, // shown to the user, e.g. "Remotive" (attribution)
    sourceJobId: String,
    url: { type: String, required: true },
    normalizedUrl: { type: String, required: true },
    fingerprint: { type: String, index: true }, // company + title + location
    postedAt: Date,
    discoveredAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },

    applyUrl: String, // direct application form, when the source exposes one
    status: { type: String, enum: ['new', 'hidden'], default: 'new' }, // saving a job creates an Application
    outreachDay: String, // the day this job was on the outreach list, e.g. "2026-12-30"
    outreachSkipped: Boolean, // "not this one": never suggested for outreach again
    analysis: analysisSchema,
    match: matchSchema,
  },
  { timestamps: true },
);

jobSchema.plugin(tenantPlugin);
uniqueIndex(jobSchema, { normalizedUrl: 1 });
uniqueIndex(jobSchema, { source: 1, sourceJobId: 1 }, { partialFilterExpression: { sourceJobId: { $type: 'string' } } });
jobSchema.index({ 'match.score': -1 });

export default mongoose.model('Job', jobSchema);
