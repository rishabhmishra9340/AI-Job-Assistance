import { getJson, toDate } from './http.js';
import { detectWorkMode } from '../../utils/jobText.js';

// Public Postings API that companies publish themselves: https://github.com/lever/postings-api
const WORKPLACE = { remote: 'remote', hybrid: 'hybrid', 'on-site': 'onsite', onsite: 'onsite' };

const mapJob = (company) => (j) => {
  const lists = (j.lists ?? []).map((l) => `${l.text}\n${l.content.replace(/<li>/g, '• ').replace(/<[^>]+>/g, '\n')}`).join('\n\n');
  const description = [j.descriptionPlain, lists, j.additionalPlain].filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  const s = j.salaryRange;
  return {
    source: 'lever',
    sourceLabel: `${company} careers (Lever)`,
    sourceJobId: `${company}:${j.id}`,
    title: j.text,
    company,
    location: j.categories?.allLocations?.join(' / ') || j.categories?.location || '',
    workMode: WORKPLACE[j.workplaceType] ?? detectWorkMode(j.categories?.location),
    jobType: j.categories?.commitment,
    salary: s ? { min: s.min, max: s.max, currency: s.currency, period: s.interval } : undefined,
    description,
    postedAt: toDate(j.createdAt),
    url: j.hostedUrl,
    applyUrl: j.applyUrl || `${j.hostedUrl}/apply`,
  };
};

export const leverCompany = (company) => ({
  key: `lever:${company}`,
  label: `Lever: ${company}`,
  minIntervalMs: 30 * 60 * 1000,
  async fetchJobs() {
    const data = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`).catch((err) => {
      throw err.httpStatus === 404 ? new Error(`Lever has no public board named "${company}"`) : err;
    });
    if (!Array.isArray(data)) throw new Error(`Lever has no public board named "${company}"`);
    return data.map(mapJob(company));
  },
});

export async function fetchLeverJob(company, id) {
  return mapJob(company)(await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(company)}/${encodeURIComponent(id)}?mode=json`));
}
