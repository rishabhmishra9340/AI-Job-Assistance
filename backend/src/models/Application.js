import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { tenantPlugin, uniqueIndex } from '../demo/tenant.js';

const { Schema } = mongoose;

export const APPLICATION_STATUSES = ['Saved', 'Ready to Apply', 'Applied', 'Interview', 'Rejected', 'No Response'];
export const SUBMITTED_STATUSES = ['Applied', 'Interview', 'Rejected', 'No Response'];

const answerSchema = new Schema(
  {
    question: String,
    answer: String,
    basedOn: String, // which profile facts the answer uses
    needsUserInput: Boolean, // the profile can't answer it; the user must
  },
  { _id: false },
);

// Generated application materials (Module 5). Everything is editable by the user before approval.
const packageSchema = new Schema(
  {
    version: Number,
    analysis: { keyRequirements: [String], niceToHaves: [String], responsibilities: [String] },
    professionalSummary: String,
    resume: {
      headline: String,
      highlightedSkills: [String],
      experience: [{ _id: false, company: String, title: String, dates: String, bullets: [String] }],
      projects: [{ _id: false, name: String, bullets: [String] }],
    },
    coverLetter: String,
    answers: [answerSchema],
    gaps: [String], // job requirements the profile does not show; never papered over
    warnings: [String], // things the fabrication checks removed or want the user to verify
    resumeWarnings: [String], // the same, for the tailored resume (generated separately, on request)
    customQuestions: [String],
    model: String,
    profileVersion: String,
    generatedAt: Date,
    resumeGeneratedAt: Date,
    editedAt: Date,
  },
  { _id: false },
);

const applicationSchema = new Schema(
  {
    job: { type: Schema.Types.ObjectId, ref: 'Job', required: true, unique: true }, // one application per job
    normalizedUrl: String, // unique: second guard against duplicates
    jobTitle: String,
    company: String,
    jobUrl: String,
    applyUrl: String,
    status: { type: String, enum: APPLICATION_STATUSES, default: 'Saved' },
    statusHistory: [{ _id: false, status: String, at: Date }],
    appliedAt: Date,
    resumeVersion: String, // e.g. "Original (resume.pdf)" or "Tailored v2: Stripe"
    notes: { type: String, default: '' },
    package: packageSchema,
    approvedAt: Date, // user approved the final details (required before form assist / marking Applied)
    approvedVersion: Number,
  },
  { timestamps: true }, // updatedAt = "last updated"
);

applicationSchema.plugin(tenantPlugin);
// A compound index can't be `sparse` in the same way, so the demo skips missing URLs with a filter instead.
uniqueIndex(applicationSchema, { normalizedUrl: 1 }, env.demo || env.onlineData ? { partialFilterExpression: { normalizedUrl: { $type: 'string' } } } : { sparse: true });

applicationSchema.pre('save', function recordStatus() {
  if (this.isNew || this.isModified('status')) this.statusHistory.push({ status: this.status, at: new Date() });
  if (this.isModified('status') && this.status === 'Applied' && !this.appliedAt) this.appliedAt = new Date();
});

export default mongoose.model('Application', applicationSchema);
