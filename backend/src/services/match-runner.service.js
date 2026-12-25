import Job from '../models/Job.js';
import Profile from '../models/Profile.js';
import { matchJob, currentVersions } from './job-matching.service.js';
import { toClientError } from './claude.service.js';

import { env } from '../config/env.js';
import { tenantKey } from '../demo/tenant.js';

const CONCURRENCY = env.matchConcurrency;
const BATCH_LIMIT = env.matchBatchLimit;

// One background run at a time (in the demo: one per visitor); the UI polls getStatus().
const IDLE = { running: false, total: 0, done: 0, scored: 0, filtered: 0, failed: 0, lastError: null, startedAt: null, finishedAt: null };
const states = new Map();

export const getStatus = () => ({ ...(states.get(tenantKey()) ?? IDLE) });

export async function startMatching({ includeStale = false } = {}) {
  const key = tenantKey();
  if (states.get(key)?.running) return getStatus();
  // Claimed before the first await, so two quick clicks can never start two runs.
  const state = { ...IDLE, running: true, startedAt: new Date() };
  states.set(key, state);
  try {
    return await run(state, key, includeStale);
  } catch (err) {
    states.delete(key);
    throw err;
  }
}

async function run(state, key, includeStale) {
  const profile = await Profile.current();
  if (!profile) throw Object.assign(new Error('Upload a resume first'), { status: 400 });

  const pending = [{ match: null }, { 'match.status': 'error' }];
  // Out of date = scored against matching data that has since changed (see matchingFingerprint).
  if (includeStale) pending.push({ 'match.profileVersion': { $nin: currentVersions(profile) } });
  const jobs = await Job.find({ status: { $ne: 'hidden' }, $or: pending }).sort({ discoveredAt: -1 }).limit(BATCH_LIMIT);

  state.total = jobs.length;

  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const saved = await matchJob(job, profile);
        saved.match.status === 'filtered' ? state.filtered++ : state.scored++;
      } catch (err) {
        const e = toClientError(err);
        state.failed++;
        state.lastError = e.message;
        job.match = { status: 'error', error: e.message, scoredAt: new Date() };
        await job.save().catch(() => {});
        // Bad credentials, or rate-limited even after the SDK's retries: stop, the rest would fail too.
        // Jobs not reached keep no score and are picked up by the next run.
        if (e.status === 500 || e.status === 429) queue.length = 0;
      } finally {
        state.done++;
      }
    }
  };
  Promise.all(Array.from({ length: CONCURRENCY }, worker)).finally(() => {
    state.running = false;
    state.finishedAt = new Date();
    // Demo visitors come and go: their last result is only kept for a few minutes.
    if (env.demo) setTimeout(() => states.get(key) === state && states.delete(key), 5 * 60_000).unref();
  });
  return getStatus();
}
