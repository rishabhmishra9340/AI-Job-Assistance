import { getJson, toDate } from './http.js';
import { htmlToText } from '../../utils/html.js';

// https://remotive.com/api-documentation — free API; their terms ask for at most ~4 calls a day,
// a link back to the Remotive job URL, and Remotive named as the source. Listings are delayed 24h.
export const remotive = {
  key: 'remotive',
  label: 'Remotive',
  minIntervalMs: 6 * 60 * 60 * 1000,
  async fetchJobs() {
    const data = await getJson('https://remotive.com/api/remote-jobs', { timeoutMs: 60000 });
    return (data.jobs ?? []).map((j) => ({
      source: 'remotive',
      sourceLabel: 'Remotive',
      sourceJobId: String(j.id),
      title: j.title,
      company: j.company_name,
      location: j.candidate_required_location || 'Remote',
      workMode: 'remote',
      jobType: j.job_type,
      salary: j.salary ? { text: j.salary } : undefined,
      description: htmlToText(j.description),
      tags: j.tags ?? [],
      postedAt: toDate(j.publication_date),
      url: j.url,
    }));
  },
};
