import mongoose from 'mongoose';
import { tenantPlugin } from '../demo/tenant.js';

// Last time each source (or each company board) was called, so we stay inside each API's fair-use limits.
const sourceRunSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  lastRunAt: Date,
});

sourceRunSchema.plugin(tenantPlugin);

export default mongoose.model('SourceRun', sourceRunSchema);
