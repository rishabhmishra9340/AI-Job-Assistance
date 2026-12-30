import mongoose from 'mongoose';
import { tenantPlugin } from '../demo/tenant.js';

const { Schema } = mongoose;

// A job-specific copy of the user's own .docx resume (same design, only the order changed, plus skills the user confirmed).
// One per application. The files never leave this machine except when the user uploads them to a form.
const tailoredResumeSchema = new Schema(
  {
    application: { type: Schema.Types.ObjectId, ref: 'Application', required: true, unique: true },
    sourceFileName: String, // the uploaded resume it was made from
    sourceUploadedAt: Date, // a newer upload makes this copy out of date
    docx: { type: Buffer, select: false },
    pdf: { type: Buffer, select: false }, // only when LibreOffice is installed
    custom: { type: Boolean, default: false }, // the user's own edited file for this job (uploaded, not generated)
    customFileName: String, // its name, used as-is when it is uploaded to the form
    changes: [String], // what moved, in plain words
    matched: [String], // job skills the resume shows
    added: [{ _id: false, skill: String, line: String }], // skills the user confirmed, and the skills line each was written on
    missing: [String], // required job skills the resume does not show (added only when the user says they have them)
  },
  { timestamps: true },
);

tailoredResumeSchema.plugin(tenantPlugin);

export default mongoose.model('TailoredResume', tailoredResumeSchema);
