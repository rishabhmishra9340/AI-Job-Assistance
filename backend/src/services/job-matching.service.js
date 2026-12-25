import crypto from 'node:crypto';
import { scoreJobMatch, analyzeJobDescription, matchingCandidate, MODEL, AI_MODE } from './ai.service.js';
import { irrelevanceReason } from './job-discovery.service.js';

// Fixed weights: the overall score is computed here, not by the model, so every job is scored the same way.
export const WEIGHTS = { skills: 0.45, experience: 0.2, title: 0.2, location: 0.15 };

const sha1 = (text) => crypto.createHash('sha1').update(text).digest('hex');

// ---------------------------------------------------------------- when is a score out of date?

/**
 * Fingerprint of exactly what matching sends to Claude about the candidate. Contact details, links, source
 * settings and the resume file are not part of it, so changing them never marks scores out of date.
 * Deterministic: matchingCandidate() builds the object with a fixed key order.
 */
// The prefix names the scoring method: scores made by the other mode count as out of date, so a list is never
// ranked with a mix of rule scores and Claude scores. (m1 = Claude, unchanged; r1 = free rules.)
export const matchingFingerprint = (profile) => `${AI_MODE === 'claude' ? 'm1' : 'r1'}:${sha1(JSON.stringify(matchingCandidate(profile)))}`;

/**
 * Versions that count as "scored against the current profile". Scores saved before fingerprints were
 * introduced hold the profile's save time instead; that still counts while the profile is unchanged.
 */
export function currentVersions(profile) {
  if (!profile) return [];
  // Scores from before fingerprints were all made by Claude, so they only count in Claude mode.
  return [matchingFingerprint(profile), AI_MODE === 'claude' && profile.updatedAt?.toISOString()].filter(Boolean);
}

/** Adds `stale: true|false` to a job's match (for the UI), given currentVersions(profile). */
export function markStale(job, versions) {
  if (job.match?.profileVersion) job.match.stale = !versions.includes(job.match.profileVersion);
  return job;
}

// ---------------------------------------------------------------- job analysis cache

/** Changes whenever the posting's actual text changes; whitespace-only differences don't count. */
export const descriptionHash = (job) =>
  sha1([job.title, job.company, job.description].map((s) => String(s ?? '').replace(/\s+/g, ' ').trim()).join('\n'));

/** The job's cached analysis, or null if there is none or it was made from a different description. */
export function cachedAnalysis(job) {
  const a = job.analysis;
  if (!a?.descriptionHash || a.descriptionHash !== descriptionHash(job)) return null;
  return {
    requiredSkills: a.requiredSkills ?? [],
    preferredSkills: a.preferredSkills ?? [],
    experienceRequirement: a.experienceRequirement ?? '',
    keyRequirements: a.keyRequirements ?? [],
    responsibilities: a.responsibilities ?? [],
  };
}

function storeAnalysis(job, analysis) {
  job.analysis = { ...analysis, descriptionHash: descriptionHash(job), model: MODEL, analyzedAt: new Date() };
  if (analysis.requiredSkills.length) job.requiredSkills = [...new Set([...analysis.requiredSkills, ...analysis.preferredSkills])];
}

/** The job's analysis: from the cache, or one Claude call (then cached on the job). */
export async function ensureJobAnalysis(job) {
  const cached = cachedAnalysis(job);
  if (cached) return cached;
  const analysis = await analyzeJobDescription(job);
  storeAnalysis(job, analysis);
  await job.save();
  return analysis;
}

// ---------------------------------------------------------------- scoring

const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

export function categoryFor(score) {
  if (score >= 80) return 'Excellent';
  if (score >= 65) return 'Good';
  if (score >= 45) return 'Average';
  return 'Poor';
}

export function recommendationFor(score, { skills, location, hardBlockers }) {
  if (hardBlockers.length || location.fit === 'incompatible') return 'Skip';
  if (score >= 75 && skills.score >= 60) return 'Apply';
  if (score >= 55) return 'Review';
  return 'Skip';
}

const FIT_LABEL = { within: 'Good fit', above: 'Over-qualified', below: 'Under-qualified', not_stated: 'Not stated' };

export function buildMatch(r, profile) {
  const dims = {
    skills: { score: clamp(r.skills.score), reason: r.skills.reason },
    experience: { score: clamp(r.experience.score), reason: r.experience.reason, fit: r.experience.fit, jobRequirement: r.experience.jobRequirement },
    title: { score: clamp(r.title.score), reason: r.title.reason },
    location: { score: clamp(r.location.score), reason: r.location.reason, fit: r.location.fit },
  };
  const score = Math.round(Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + dims[k].score * w, 0));
  const years = profile.totalExperienceYears;
  return {
    status: 'scored',
    score,
    category: categoryFor(score),
    recommendation: recommendationFor(score, { skills: dims.skills, location: dims.location, hardBlockers: r.hardBlockers }),
    matchingSkills: r.skills.matching,
    missingSkills: r.skills.missingRequired,
    missingPreferredSkills: r.skills.missingPreferred,
    experienceCompatibility: `${FIT_LABEL[r.experience.fit]}: job asks ${r.experience.jobRequirement || 'no stated years'}; you have ${years ?? '?'} yrs`,
    explanation: r.explanation,
    hardBlockers: r.hardBlockers,
    dimensions: dims,
    profileVersion: matchingFingerprint(profile),
    model: MODEL,
    scoredAt: new Date(),
  };
}

const DISCOVERED = new Set(['remotive', 'arbeitnow', 'greenhouse', 'lever', 'adzuna', 'ashby', 'smartrecruiters']);

/** Scores one job and saves it. `force` skips the relevance pre-filter. One Claude call at most. */
export async function matchJob(job, profile, { force = false } = {}) {
  // Pre-filter: don't spend a Claude call on listings that clearly don't fit (preferences may have
  // changed since discovery). Jobs the user added themselves are always scored.
  if (!force && DISCOVERED.has(job.source)) {
    const reason = irrelevanceReason(job, profile);
    if (reason) {
      job.match = { status: 'filtered', recommendation: 'Skip', explanation: reason, profileVersion: matchingFingerprint(profile), scoredAt: new Date() };
      return job.save();
    }
  }

  const analysis = cachedAnalysis(job);
  const r = await scoreJobMatch({ job, profile, analysis });
  if (!analysis) storeAnalysis(job, r.jobAnalysis); // first match: cache the analysis that came with the score
  job.match = buildMatch(r, profile);
  if (!job.experience?.text && r.experience.jobRequirement) job.experience = { ...job.experience, text: r.experience.jobRequirement };
  return job.save();
}
