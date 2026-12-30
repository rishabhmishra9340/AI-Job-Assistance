import mongoose from 'mongoose';
import { tenantPlugin } from '../demo/tenant.js';

const { Schema } = mongoose;

export const CONTACT_KINDS = ['recruiter', 'manager', 'employee'];
export const CONTACT_STATUSES = ['open', 'replied', 'stopped'];

const text = { type: String, default: '' };

// A person at a company you want to work for. The app writes the messages; you send them yourself.
const contactSchema = new Schema(
  {
    job: { type: Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
    jobTitle: String,
    company: String,
    name: text,
    role: text,
    kind: { type: String, enum: CONTACT_KINDS, default: 'recruiter' }, // decides what the message asks for
    email: text, // empty = you write to them on LinkedIn
    link: text,
    status: { type: String, enum: CONTACT_STATUSES, default: 'open' },
    draft: { type: new Schema({ subject: String, message: String }, { _id: false }) }, // your own wording of the next message
    // Days are "2026-12-30" as you see them on your calendar, so time zones never move a reminder.
    sends: [{ _id: false, on: String, subject: String, message: String }], // the first message, then the follow-ups
    nextOn: { type: String, default: null }, // when the next follow-up is due
  },
  { timestamps: true },
);

contactSchema.plugin(tenantPlugin);

export default mongoose.model('Contact', contactSchema);
