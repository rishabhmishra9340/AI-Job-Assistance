import { getJson, toDate } from './http.js';
import { htmlToText } from '../../utils/html.js';
import { detectWorkMode } from '../../utils/jobText.js';

// Public Job Board API that companies publish themselves: https://developers.greenhouse.io/job-board.html
const mapJob = (token) => (j) => {
  const description = htmlToText(j.content);
  return {
    source: 'greenhouse',
    sourceLabel: `${j.company_name || token} careers (Greenhouse)`,
    sourceJobId: `${token}:${j.id}`,
    title: j.title,
    company: j.company_name || token,
    location: j.location?.name || '',
    workMode: detectWorkMode(j.location?.name, j.title),
    description,
    postedAt: toDate(j.first_published || j.updated_at),
    url: j.absolute_url,
    // Greenhouse's own hosted form (company sites often embed it in an iframe instead).
    applyUrl: `https://job-boards.greenhouse.io/${encodeURIComponent(token)}/jobs/${j.id}`,
  };
};

export const greenhouseBoard = (token) => ({
  key: `greenhouse:${token}`,
  label: `Greenhouse: ${token}`,
  minIntervalMs: 30 * 60 * 1000,
  async fetchJobs() {
    const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`).catch((err) => {
      throw err.httpStatus === 404 ? new Error(`Greenhouse has no public board named "${token}"`) : err;
    });
    return (data.jobs ?? []).map(mapJob(token));
  },
});

export async function fetchGreenhouseJob(token, id) {
  return mapJob(token)(await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs/${encodeURIComponent(id)}`));
}
