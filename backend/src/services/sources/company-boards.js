import { env } from '../../config/env.js';
import { greenhouseBoard } from './greenhouse.js';
import { leverCompany } from './lever.js';
import { fetchAshbyBoard } from './ashby.js';
import { fetchSmartRecruitersCompany } from './smartrecruiters.js';

const FETCH = {
  greenhouse: (c) => greenhouseBoard(c.slug).fetchJobs(),
  lever: (c) => leverCompany(c.slug).fetchJobs(),
  ashby: (c) => fetchAshbyBoard(c.slug, c.name),
  smartrecruiters: (c, wanted) => fetchSmartRecruitersCompany(c.slug, c.name, wanted),
};
export const BOARD_TYPES = Object.keys(FETCH);

const CONCURRENCY = env.demo ? 2 : 4; // a free hosting plan has little memory

/**
 * Many company boards read as one source: a few at a time, and one board that fails is reported
 * in `warning` instead of stopping the others. Each board is still read at most once per interval.
 */
export function companyBoards({ key, label, companies, minIntervalMs }) {
  return {
    key,
    label,
    minIntervalMs,
    async fetchJobs(wanted) {
      const jobs = [];
      const failed = [];
      let read = 0;
      let next = 0;
      async function worker() {
        while (next < companies.length) {
          const c = companies[next++];
          try {
            const found = await FETCH[c.ats](c, wanted);
            // Lever names the company by its slug ("zeta"); the list has the real name.
            for (const j of found) if (c.name && (!j.company || j.company.toLowerCase() === c.slug)) j.company = c.name;
            // Thousands of full job texts are too much for a small server: only possible ones are kept.
            read += found.length;
            jobs.push(...found.filter((j) => wanted.title(j.title)));
          } catch {
            failed.push(c.name || c.slug);
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));
      if (failed.length === companies.length) throw new Error(`None of the boards could be read (${failed.slice(0, 5).join(', ')})`);
      if (failed.length) jobs.warning = `${failed.length} of ${companies.length} boards could not be read: ${failed.slice(0, 8).join(', ')}${failed.length > 8 ? '…' : ''}`;
      jobs.read = read;
      return jobs;
    },
  };
}
