import { getJson, toDate } from './http.js';
import { detectWorkMode } from '../../utils/jobText.js';

// Official aggregator API (covers India and ~20 other countries): https://developer.adzuna.com
// Free key required: ADZUNA_APP_ID / ADZUNA_APP_KEY. Descriptions are snippets (~500 chars).
const MAX_TITLES = 3;

import { env } from '../../config/env.js';

export const adzunaEnabled = () => Boolean(env.adzuna.appId && env.adzuna.appKey);

export const adzuna = (prefs) => ({
  key: `adzuna:${prefs.sources?.adzunaCountry || 'in'}`,
  label: 'Adzuna',
  minIntervalMs: 60 * 60 * 1000,
  async fetchJobs() {
    const country = (prefs.sources?.adzunaCountry || 'in').toLowerCase();
    const where = prefs.locations?.find((l) => !/remote/i.test(l)) || '';
    const jobs = [];
    for (const what of (prefs.desiredRoles ?? []).slice(0, MAX_TITLES)) {
      const q = new URLSearchParams({
        app_id: env.adzuna.appId,
        app_key: env.adzuna.appKey,
        what,
        results_per_page: '50',
        'content-type': 'application/json',
      });
      if (where) q.set('where', where);
      const data = await getJson(`https://api.adzuna.com/v1/api/jobs/${country}/search/1?${q}`);
      for (const j of data.results ?? []) {
        jobs.push({
          source: 'adzuna',
          sourceLabel: 'Adzuna',
          sourceJobId: String(j.id),
          title: j.title?.replace(/<[^>]+>/g, ''),
          company: j.company?.display_name || '',
          location: j.location?.display_name || '',
          workMode: detectWorkMode(j.title, j.description),
          jobType: j.contract_time,
          salary: j.salary_min || j.salary_max ? { min: j.salary_min, max: j.salary_max, period: 'year', text: j.salary_is_predicted === '1' ? 'estimated by Adzuna' : '' } : undefined,
          description: (j.description || '').replace(/<[^>]+>/g, ''),
          postedAt: toDate(j.created),
          url: j.redirect_url,
        });
      }
    }
    return jobs;
  },
});
