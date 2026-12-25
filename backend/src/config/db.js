import mongoose from 'mongoose';
import { env } from './env.js';

// "mongodb+srv://user:secret@host/db" → "mongodb+srv://user:***@host/db": never print a database password.
export const redactUri = (uri) => String(uri).replace(/\/\/([^:/@]+):([^@]+)@/, '//$1:***@');

export async function connectDb() {
  try {
    await mongoose.connect(env.mongoUri);
  } catch (err) {
    console.error(`Could not connect to MongoDB at ${redactUri(env.mongoUri)}: ${String(err.message).replaceAll(env.mongoUri, redactUri(env.mongoUri))}`);
    process.exit(1);
  }
  console.log('MongoDB connected');
}
