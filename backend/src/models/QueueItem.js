import mongoose from 'mongoose';
import { tenantPlugin } from '../demo/tenant.js';

const { Schema } = mongoose;

export const QUEUE_STATES = ['queued', 'open', 'done', 'skipped'];

// The apply queue: applications the user picked to go through one after another.
// Readiness (needs answers / needs approval / approved) is read from the application each time.
const queueItemSchema = new Schema(
  {
    application: { type: Schema.Types.ObjectId, ref: 'Application', required: true, unique: true },
    position: { type: Number, required: true },
    state: { type: String, enum: QUEUE_STATES, default: 'queued' },
    report: Schema.Types.Mixed, // what form filling did, the last time the form was opened
    openedAt: Date,
    finishedAt: Date,
  },
  { timestamps: true },
);

queueItemSchema.plugin(tenantPlugin);

export default mongoose.model('QueueItem', queueItemSchema);
