import mongoose from 'mongoose';
import Job from '../models/Job.js';
import Profile from '../models/Profile.js';
import { APPLICATION_STATUSES } from '../models/Application.js';
import { discoverJobs, saveJob } from '../services/job-discovery.service.js';
import { jobFromUrl, jobFromText } from '../services/job-import.service.js';
import { matchJob, currentVersions, markStale } from '../services/job-matching.service.js';
import { startMatching, getStatus } from '../services/match-runner.service.js';
import { toClientError } from '../services/claude.service.js';
import { httpError } from '../utils/errors.js';
import { env } from '../config/env.js';
import { isVisitor } from '../demo/tenant.js';

const rx = (s) => new RegExp(String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

const SORTS = {
  score: { 'match.score': -1, discoveredAt: -1 },
  newest: { discoveredAt: -1 },
  posted: { postedAt: -1, discoveredAt: -1 },
};

/**
 * GET /api/jobs. Filters (all optional):
 *   minScore, category, recommendation, location, title, company, q,
 *   maxExperience (jobs asking for at most N years, or not stating any),
 *   applicationStatus (one of the statuses, or "none"), hidden=true, sort, limit
 */
export async function listJobs(req, res) {
  const f = req.query;
  const match = { status: f.hidden === 'true' ? 'hidden' : { $ne: 'hidden' } };
  if (f.minScore) match['match.score'] = { $gte: Number(f.minScore) };
  if (f.category) match['match.category'] = f.category;
  if (f.recommendation === 'none') match.$or = [{ match: null }, { 'match.status': { $in: ['error', 'filtered'] } }];
  else if (f.recommendation) match['match.recommendation'] = f.recommendation;
  if (f.location) match.location = rx(f.location);
  if (f.title) match.title = rx(f.title);
  if (f.company) match.company = rx(f.company);
  if (f.maxExperience !== undefined && f.maxExperience !== '') {
    match.$and = [{ $or: [{ 'experience.min': { $lte: Number(f.maxExperience) } }, { 'experience.min': null }] }];
  }
  if (f.q) (match.$and ??= []).push({ $or: [{ title: rx(f.q) }, { company: rx(f.q) }, { location: rx(f.q) }] });

  const pipeline = [
    { $match: match },
    { $lookup: { from: 'applications', localField: '_id', foreignField: 'job', as: 'application', pipeline: [{ $project: { status: 1, appliedAt: 1 } }] } },
    { $set: { application: { $first: '$application' } } },
  ];
  if (f.applicationStatus === 'none') pipeline.push({ $match: { application: null } });
  else if (APPLICATION_STATUSES.includes(f.applicationStatus)) pipeline.push({ $match: { 'application.status': f.applicationStatus } });
  pipeline.push({ $sort: SORTS[f.sort] ?? SORTS.score }, { $limit: Math.min(Number(f.limit) || 200, 500) }, { $project: { description: 0, analysis: 0 } });

  const [jobs, profile] = await Promise.all([Job.aggregate(pipeline), Profile.current()]);
  const versions = currentVersions(profile);
  for (const j of jobs) markStale(j, versions);
  res.json({ jobs });
}

export async function getJob(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Job not found');
  const [job] = await Job.aggregate([
    { $match: { _id: new mongoose.Types.ObjectId(req.params.id) } },
    { $lookup: { from: 'applications', localField: '_id', foreignField: 'job', as: 'application', pipeline: [{ $project: { status: 1, appliedAt: 1 } }] } },
    { $set: { application: { $first: '$application' } } },
  ]);
  if (!job) throw httpError(404, 'Job not found');
  markStale(job, currentVersions(await Profile.current()));
  res.json(job);
}

export async function discover(_req, res) {
  res.json({ summary: await discoverJobs() });
}

async function importAndMatch(raw, res) {
  const profile = await Profile.current();
  if (!profile) throw httpError(400, 'Upload a resume first');
  const { result, job } = await saveJob(raw, profile);
  if (result === 'invalid') throw httpError(400, 'The job has no valid URL');
  if (result === 'duplicate') return res.status(200).json({ duplicate: true, job });
  try {
    res.status(201).json({ job: await matchJob(job, profile, { force: true }) });
  } catch (err) {
    // Keep the imported job; it can be re-matched later.
    const e = toClientError(err);
    job.match = { status: 'error', error: e.message, scoredAt: new Date() };
    await job.save();
    res.status(201).json({ job, matchError: e.message });
  }
}

export const importUrl = async (req, res) => importAndMatch(await jobFromUrl(String(req.body?.url ?? '')), res);
export async function importText(req, res) {
  if (isVisitor()) {
    if (req.body.text.length > 20_000) throw httpError(400, 'That is very long. Paste only the job itself (up to 20,000 characters).');
    if ((await Job.countDocuments()) >= env.demoMaxJobs) throw httpError(429, `The demo holds up to ${env.demoMaxJobs} jobs.`, 'DEMO_LIMIT');
  }
  await importAndMatch(await jobFromText(req.body?.text, req.body?.url), res);
}

export async function startMatch(req, res) {
  res.status(202).json(await startMatching({ includeStale: Boolean(req.body?.includeStale) }));
}

export const matchStatus = (_req, res) => res.json(getStatus());

export async function rematch(req, res) {
  const [job, profile] = await Promise.all([Job.findById(req.params.id), Profile.current()]);
  if (!job) throw httpError(404, 'Job not found');
  if (!profile) throw httpError(400, 'Upload a resume first');
  res.json(await matchJob(job, profile, { force: true }));
}

export async function setHidden(req, res) {
  const hidden = Boolean(req.body?.hidden);
  const job = await Job.findByIdAndUpdate(req.params.id, { status: hidden ? 'hidden' : 'new' }, { returnDocument: 'after' }).select('-description');
  if (!job) throw httpError(404, 'Job not found');
  res.json(job);
}
