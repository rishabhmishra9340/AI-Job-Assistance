import { getJson, toDate } from './http.js';
import { htmlToText } from '../../utils/html.js';

// Public Posting API that companies publish themselves: https://developers.smartrecruiters.com/docs/posting-api
// The list has no description, so only the jobs `wanted` accepts are fetched one by one.
const API = 'https://api.smartrecruiters.com/v1/companies';
const MAX_LISTED = 500;
const MAX_DETAILS = 40;

const where = (l = {}) => [l.fullLocation || [l.city, l.country?.toUpperCase()].filter(Boolean).join(', '), l.remote ? 'Remote' : ''].filter(Boolean).join(' / ');

function mapJob(company, name, d) {
  const sections = d.jobAd?.sections ?? {};
  const description = ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription']
    .map((k) => sections[k])
    .filter((s) => s?.text)
    .map((s) => `${s.title ?? ''}\n${htmlToText(s.text)}`.trim())
    .join('\n\n');
  return {
    source: 'smartrecruiters',
    sourceLabel: `${name} careers (SmartRecruiters)`,
    sourceJobId: `${company}:${d.id}`,
    title: d.name,
    company: d.company?.name || name,
    location: where(d.location),
    workMode: d.location?.remote ? 'remote' : d.location?.hybrid ? 'hybrid' : 'onsite',
    jobType: d.typeOfEmployment?.label,
    description,
    postedAt: toDate(d.releasedDate),
    url: d.postingUrl,
    applyUrl: d.applyUrl,
  };
}

/** One company's jobs. `wanted({ title, location })` picks which ones are worth fetching in full. */
export async function fetchSmartRecruitersCompany(company, name = company, wanted = () => true) {
  const listed = [];
  for (let offset = 0; offset < MAX_LISTED; offset += 100) {
    const page = await getJson(`${API}/${encodeURIComponent(company)}/postings?limit=100&offset=${offset}`);
    listed.push(...(page.content ?? []));
    if (!page.content?.length || listed.length >= (page.totalFound ?? 0)) break;
  }
  if (!listed.length) return [];
  const picked = listed.filter((p) => wanted({ title: p.name, location: where(p.location) })).slice(0, MAX_DETAILS);
  const jobs = [];
  for (const p of picked) {
    try {
      jobs.push(mapJob(company, name, await getJson(`${API}/${encodeURIComponent(company)}/postings/${encodeURIComponent(p.id)}`)));
    } catch {
      // One posting that fails to load doesn't stop the rest.
    }
  }
  return jobs;
}
