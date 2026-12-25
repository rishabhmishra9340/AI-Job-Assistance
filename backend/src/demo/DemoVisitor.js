import mongoose from 'mongoose';

// One person trying the demo. Only a hash of their cookie is stored. No name, no email, no address.
const schema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  tenant: { type: String, required: true },
  changes: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('DemoVisitor', schema);
