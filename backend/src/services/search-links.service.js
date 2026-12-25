/*
 * Manual search destinations: LinkedIn, Naukri and Indeed. These are NOT job sources. Nothing here fetches,
 * reads or opens their pages. The app only builds links and search terms from your preferences; you open
 * them in your own browser (not the assistant browser) and search yourself.
 *
 * `prefill` says whether a link may carry your search (a "deep link"). It follows each site's terms as
 * checked on 2026-12-21:
 * - LinkedIn: User Agreement 8.2 forbids deep-linking to its pages "for any purpose other than to promote
 *   your profile" without consent, so only its home page is linked.
 * - Naukri: its terms page refuses automated reading, so they could not be checked. Home page only until
 *   you have read them; set prefill to true here if they allow it.
 * - Indeed: no linking restriction found in its Terms (last updated 29 Sep 2026); search links are prefilled.
 */

const MAX_SEARCHES = 6;

// Indeed runs one site per country; the currency in your settings picks it (default: indeed.com).
const INDEED_HOST = { INR: 'in.indeed.com', GBP: 'uk.indeed.com', CAD: 'ca.indeed.com', AUD: 'au.indeed.com', SGD: 'sg.indeed.com', AED: 'ae.indeed.com' };

const indeedHost = (preferences) => INDEED_HOST[String(preferences.currency ?? '').toUpperCase()] ?? 'www.indeed.com';

const WORK_MODE = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' };

const clean = (list) => [...new Set((list ?? []).map((s) => String(s).trim()).filter(Boolean))];

function experienceText({ minExperience: min, maxExperience: max }) {
  const has = (n) => typeof n === 'number' && Number.isFinite(n);
  if (has(min) && has(max)) return min === max ? `${min} years` : `${min}–${max} years`;
  if (has(min)) return `${min}+ years`;
  if (has(max)) return `up to ${max} years`;
  return '';
}

/** What to type into any job site's search: shown with copy buttons. */
export function searchTerms(preferences = {}) {
  return {
    roles: clean(preferences.desiredRoles),
    locations: clean(preferences.locations),
    workMode: WORK_MODE[preferences.remote] ?? '',
    experience: experienceText(preferences),
    technologies: clean(preferences.preferredTechnologies).slice(0, 5),
  };
}

function indeedSearches(terms, preferences) {
  const host = indeedHost(preferences);
  // "Remote" is a location on Indeed; otherwise one search per saved location, or anywhere.
  const places = terms.workMode === 'Remote' ? ['Remote'] : terms.locations.length ? terms.locations : [''];
  const searches = [];
  for (const role of terms.roles) {
    for (const place of places) {
      if (searches.length === MAX_SEARCHES) return searches;
      const query = new URLSearchParams({ q: role, ...(place && { l: place }) });
      searches.push({ label: place ? `${role} · ${place}` : role, url: `https://${host}/jobs?${query}` });
    }
  }
  return searches;
}

const PLATFORMS = [
  {
    id: 'linkedin',
    name: 'LinkedIn',
    homeUrl: 'https://www.linkedin.com/',
    prefill: false,
    note: "LinkedIn's User Agreement does not allow other apps to deep-link into its pages, so this opens the home page. Use the search terms below in its Jobs search.",
  },
  {
    id: 'naukri',
    name: 'Naukri',
    homeUrl: 'https://www.naukri.com/',
    prefill: false,
    note: "Naukri's terms could not be checked automatically, so this opens the home page. Use the search terms below in its job search.",
  },
  {
    id: 'indeed',
    name: 'Indeed',
    homeUrl: (preferences) => `https://${indeedHost(preferences)}/`,
    prefill: true,
    build: indeedSearches,
    note: 'Each link opens an Indeed search for one of your target titles. Add filters such as experience on the site.',
  },
];

/** Links and terms for the "Search job sites yourself" panel. */
export function buildSearchLinks(preferences = {}) {
  const terms = searchTerms(preferences);
  return {
    terms,
    platforms: PLATFORMS.map(({ id, name, homeUrl, prefill, build, note }) => ({
      id,
      name,
      homeUrl: typeof homeUrl === 'function' ? homeUrl(preferences) : homeUrl,
      prefilled: prefill,
      note,
      searches: prefill && build ? build(terms, preferences) : [],
    })),
  };
}
