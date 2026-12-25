import { getJson, toDate } from './http.js';
import { htmlToText } from '../../utils/html.js';
import { detectWorkMode } from '../../utils/jobText.js';

// https://www.arbeitnow.com/blog/job-board-api — free public API (mostly Germany/Europe),
// updated hourly, 300 jobs per page. Terms ask for a link back.
const PAGES = 3;

export const arbeitnow = {
  key: 'arbeitnow',
  label: 'Arbeitnow',
  minIntervalMs: 60 * 60 * 1000,
  async fetchJobs() {
    const jobs = [];
    for (let page = 1; page <= PAGES; page++) {
      const data = await getJson(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
      for (const j of data.data ?? []) {
        jobs.push({
          source: 'arbeitnow',
          sourceLabel: 'Arbeitnow',
          sourceJobId: j.slug,
          title: j.title,
          company: j.company_name,
          location: j.location || '',
          workMode: j.remote ? 'remote' : detectWorkMode(j.location, ...(j.tags ?? [])),
          jobType: (j.job_types ?? []).join(', '),
          description: htmlToText(j.description),
          tags: j.tags ?? [],
          postedAt: toDate(j.created_at),
          url: j.url,
        });
      }
      if (!data.links?.next) break;
    }
    return jobs;
  },
};
