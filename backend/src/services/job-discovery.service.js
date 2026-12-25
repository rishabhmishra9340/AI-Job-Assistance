import Job from '../models/Job.js';
import Profile from '../models/Profile.js';
import SourceRun from '../models/SourceRun.js';
import { remotive } from './sources/remotive.js';
import { arbeitnow } from './sources/arbeitnow.js';
import { greenhouseBoard } from './sources/greenhouse.js';
import { leverCompany } from './sources/lever.js';
import { adzuna, adzunaEnabled } from './sources/adzuna.js';
import { companyBoards } from './sources/company-boards.js';
import { STARTER_COMPANIES } from '../data/company-boards.js';
import { normalizeUrl, jobFingerprint } from '../utils/url.js';
import { extractSkills, extractExperience, titleRelevance, locationFits, offTrackTitle, titleYears } from '../utils/jobText.js';

import { env } from '../config/env.js';
import { tenantKey, isVisitor } from '../demo/tenant.js';
import { sampleSource } from '../demo/sample-jobs.js';

const MAX_AGE_DAYS = env.discoveryMaxAgeDays;

function enabledSources(prefs) {
  const s = prefs.sources ?? {};
  const list = [];
  if (s.remotive) list.push(remotive);
  if (s.arbeitnow) list.push(arbeitnow);
  if (s.adzuna && adzunaEnabled()) list.push(adzuna(prefs));
  for (const t of s.greenhouseBoards ?? []) if (t.trim()) list.push(greenhouseBoard(t.trim().toLowerCase()));
  for (const c of s.leverCompanies ?? []) if (c.trim()) list.push(leverCompany(c.trim().toLowerCase()));
  for (const b of s.ashbyBoards ?? []) {
    if (b.trim()) list.push(companyBoards({ key: `ashby:${b.trim()}`, label: `Ashby: ${b.trim()}`, minIntervalMs: 30 * 60 * 1000, companies: [{ ats: 'ashby', slug: b.trim(), name: b.trim() }] }));
  }
  for (const c of s.smartRecruitersCompanies ?? []) {
    if (c.trim()) list.push(companyBoards({ key: `smartrecruiters:${c.trim()}`, label: `SmartRecruiters: ${c.trim()}`, minIntervalMs: 30 * 60 * 1000, companies: [{ ats: 'smartrecruiters', slug: c.trim(), name: c.trim() }] }));
  }
  if (s.starterCompanies) {
    list.push(companyBoards({
      key: 'companies:starter',
      label: `Company career pages (${STARTER_COMPANIES.length} companies)`,
      minIntervalMs: 3 * 60 * 60 * 1000,
      companies: STARTER_COMPANIES,
    }));
  }
  return list;
}

export function searchTerms(profile) {
  const prefs = profile.preferences ?? {};
  const titles = prefs.desiredRoles?.length ? prefs.desiredRoles : [profile.currentTitle].filter(Boolean);
  const techs = prefs.preferredTechnologies?.length
    ? prefs.preferredTechnologies
    : [...(profile.technicalSkills ?? []), ...(profile.frameworks ?? [])];
  return { titles, techs: techs.map((t) => t.toLowerCase()) };
}

/** Cheap, deterministic relevance check. Returns null when relevant, or the reason it isn't. */
export function irrelevanceReason(job, profile) {
  const prefs = profile.preferences ?? {};
  const { titles, techs } = searchTerms(profile);
  const rel = titleRelevance(job.title, titles);
  const text = `${job.title}\n${(job.tags ?? []).join(' ')}\n${job.description}`;
  const hits = extractSkills(text, techs).filter((s) => techs.includes(s)).length;

  const relevant = titles.length
    ? rel === 1 || (rel >= 0.5 && hits >= 1) || (rel > 0 && hits >= 3)
    : hits >= 3;
  if (!relevant) return `Title/tech mismatch (title ${Math.round(rel * 100)}%, ${hits} preferred technologies)`;
  const off = offTrackTitle(job.title, titles);
  if (off) return `A different kind of role ("${off}" in the title)`;
  const years = titleYears(job.title)?.min ?? job.experience?.min ?? extractExperience(job.description || '').min;
  if (prefs.maxExperience != null && years != null && years > prefs.maxExperience + 1) return `Asks for ${years}+ years; your range ends at ${prefs.maxExperience}`;
  if (prefs.remote === 'remote' && job.workMode === 'onsite') return 'On-site role; you want remote only';
  if (!locationFits(job, prefs.locations)) return `Location (${job.location || 'not stated'}) is not one of your preferred locations`;
  if (job.postedAt && Date.now() - job.postedAt.getTime() > MAX_AGE_DAYS * 864e5) return `Posted more than ${MAX_AGE_DAYS} days ago`;
  return null;
}

/** Insert unless a duplicate exists. Returns 'added' | 'duplicate' | 'invalid'. */
export async function saveJob(raw, profile) {
  let normalizedUrl;
  try {
    normalizedUrl = normalizeUrl(raw.url);
  } catch {
    return { result: 'invalid' };
  }
  const fingerprint = raw.company ? jobFingerprint(raw) : undefined;
  const or = [{ normalizedUrl }];
  if (fingerprint) or.push({ fingerprint });
  if (raw.sourceJobId) or.push({ source: raw.source, sourceJobId: raw.sourceJobId });

  const existing = await Job.findOneAndUpdate({ $or: or }, { $set: { lastSeenAt: new Date() } });
  if (existing) return { result: 'duplicate', job: existing };

  const { techs } = searchTerms(profile);
  const exp = extractExperience(raw.description || '');
  try {
    const job = await Job.create({
      ...raw,
      normalizedUrl,
      fingerprint,
      experience: raw.experience?.text ? raw.experience : exp,
      requiredSkills: raw.requiredSkills?.length ? raw.requiredSkills : extractSkills(`${raw.title}\n${raw.description}`, techs),
    });
    return { result: 'added', job };
  } catch (err) {
    if (err.code === 11000) return { result: 'duplicate' }; // lost a race with a concurrent insert
    throw err;
  }
}

const running = new Set(); // one search at a time (in the demo: per visitor)

export async function discoverJobs() {
  const key = tenantKey();
  if (running.has(key)) throw Object.assign(new Error('A search is already running'), { status: 409 });
  running.add(key);
  try {
    const profile = await Profile.current();
    if (!profile) throw Object.assign(new Error('Upload a resume first'), { status: 400 });
    const sources = isVisitor() ? [sampleSource] : enabledSources(profile.preferences ?? {});
    if (!sources.length) throw Object.assign(new Error('Turn on at least one place to search in Settings'), { status: 400 });

    // Sources that must fetch each job separately only fetch those that could pass the filter.
    const { titles } = searchTerms(profile);
    const prefs = profile.preferences ?? {};
    const titleFits = (title) => Boolean(title) && (!titles.length || titleRelevance(title, titles) > 0) && !offTrackTitle(title, titles);
    const wanted = ({ title, location }) =>
      titleFits(title) && locationFits({ location, workMode: /remote/i.test(location) ? 'remote' : '' }, prefs.locations);

    wanted.title = titleFits;

    const summary = [];
    for (const src of sources) {
      const row = { source: src.label, fetched: 0, relevant: 0, added: 0, duplicates: 0 };
      summary.push(row);

      const last = src.minIntervalMs && await SourceRun.findOne({ key: src.key });
      const nextAllowed = last?.lastRunAt ? last.lastRunAt.getTime() + src.minIntervalMs : 0;
      if (nextAllowed > Date.now()) {
        row.skipped = 'Checked recently (fair-use limit)';
        row.nextAllowedAt = new Date(nextAllowed).toISOString();
        continue;
      }

      try {
        const jobs = await src.fetchJobs(wanted);
        row.fetched = jobs.read ?? jobs.length;
        if (jobs.warning) row.warning = jobs.warning;
        for (const job of jobs) {
          if (!job.title || !job.url || irrelevanceReason(job, profile)) continue;
          row.relevant++;
          const { result } = await saveJob(job, profile);
          if (result === 'added') row.added++;
          else if (result === 'duplicate') row.duplicates++;
        }
      } catch (err) {
        row.error = err.message;
      } finally {
        if (src.minIntervalMs) await SourceRun.updateOne({ key: src.key }, { lastRunAt: new Date() }, { upsert: true });
      }
    }
    return summary;
  } finally {
    running.delete(key);
  }
}
