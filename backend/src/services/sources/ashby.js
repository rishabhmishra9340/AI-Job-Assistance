import { getJson, toDate } from './http.js';
import { htmlToText } from '../../utils/html.js';
import { detectWorkMode } from '../../utils/jobText.js';

// Public Job Postings API that companies publish themselves: https://developers.ashbyhq.com/docs/public-job-posting-api
const MODE = { Remote: 'remote', Hybrid: 'hybrid', OnSite: 'onsite' };
const TYPE = { FullTime: 'Full-time', PartTime: 'Part-time', Contract: 'Contract', Intern: 'Internship', Temporary: 'Temporary' };

const mapJob = (board, company) => (j) => {
  const location = [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter(Boolean).join(' / ');
  return {
    source: 'ashby',
    sourceLabel: `${company} careers (Ashby)`,
    sourceJobId: `${board}:${j.id}`,
    title: j.title,
    company,
    location,
    workMode: MODE[j.workplaceType] ?? (j.isRemote ? 'remote' : detectWorkMode(location, j.title)),
    jobType: TYPE[j.employmentType],
    description: j.descriptionPlain || htmlToText(j.descriptionHtml),
    postedAt: toDate(j.publishedAt),
    url: j.jobUrl,
    applyUrl: j.applyUrl,
  };
};

/** Every listed job on one company's Ashby board. */
export async function fetchAshbyBoard(board, company = board) {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}`).catch((err) => {
    throw err.httpStatus === 404 ? new Error(`Ashby has no public board named "${board}"`) : err;
  });
  if (!Array.isArray(data?.jobs)) throw new Error(`Ashby has no public board named "${board}"`);
  return data.jobs.filter((j) => j.isListed !== false).map(mapJob(board, company));
}
