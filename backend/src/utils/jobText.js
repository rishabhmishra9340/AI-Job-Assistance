import { normalizeText } from './url.js';

// Common technologies, used to pull skills out of a description before Claude has seen it.
const VOCAB = [
  'javascript', 'typescript', 'python', 'java', 'kotlin', 'swift', 'golang', 'rust', 'c++', 'c#', '.net', 'php', 'ruby', 'scala',
  'react', 'react native', 'next.js', 'vue', 'angular', 'svelte', 'redux', 'node.js', 'express', 'nestjs', 'django', 'flask', 'fastapi',
  'spring', 'spring boot', 'rails', 'laravel', 'graphql', 'rest api', 'restful', 'grpc', 'html', 'css', 'tailwind', 'sass', 'webpack', 'vite',
  'mongodb', 'mongoose', 'postgresql', 'postgres', 'mysql', 'sql', 'redis', 'elasticsearch', 'opensearch', 'dynamodb', 'kafka', 'rabbitmq',
  'aws', 'lambda', 'azure', 'gcp', 'docker', 'kubernetes', 'terraform', 'ci/cd', 'jenkins', 'github actions', 'linux', 'git',
  'jest', 'vitest', 'cypress', 'playwright', 'selenium', 'microservices', 'serverless', 'socket.io', 'websockets',
  'machine learning', 'pytorch', 'tensorflow', 'llm', 'figma', 'agile', 'scrum',
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function extractSkills(text, extra = []) {
  const hay = ` ${text.toLowerCase()} `;
  const terms = [...new Set([...VOCAB, ...extra.map((s) => s.toLowerCase().trim()).filter(Boolean)])];
  return terms.filter((t) => new RegExp(`(^|[^a-z0-9])${esc(t)}($|[^a-z0-9+#])`, 'i').test(hay));
}

// "3+ years", "3-5 years", "minimum 4 yrs of experience"
export function extractExperience(text) {
  const m = text.match(/(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+\w+){0,4}\s+experience/i)
    || text.match(/experience[^.\n]{0,40}?(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?)/i);
  if (!m) return { text: '' };
  const min = Number(m[1]);
  const max = m[2] ? Number(m[2]) : undefined;
  return { min, max, text: m[0].trim() };
}

export function detectWorkMode(...parts) {
  const s = parts.filter(Boolean).join(' ').toLowerCase();
  if (/\bhybrid\b/.test(s)) return 'hybrid';
  if (/\b(remote|work from home|wfh|anywhere|telecommute)\b/.test(s)) return 'remote';
  if (/\b(on-?site|in-office|in office)\b/.test(s)) return 'onsite';
  return 'unknown';
}

const ROLE_SYNONYMS = { engineer: 'developer', dev: 'developer', programmer: 'developer', swe: 'developer', sde: 'developer' };
const SENIORITY = new Set(['senior', 'sr', 'junior', 'jr', 'lead', 'principal', 'staff', 'mid', 'level', 'i', 'ii', 'iii', 'iv', 'associate', 'intern', 'head', 'of', 'the', 'and', 'a', '-', '/', '&']);

const titleTokens = (t) =>
  normalizeText(t)
    .replace(/\bfull ?stack\b/g, 'fullstack')
    .replace(/\bfront ?end\b/g, 'frontend')
    .replace(/\bback ?end\b/g, 'backend')
    .split(' ')
    .map((w) => ROLE_SYNONYMS[w] ?? w)
    .filter((w) => w && !SENIORITY.has(w));

// Role nouns shared by most tech titles; they only count when a title has nothing more specific.
const GENERIC = new Set(['developer', 'engineer', 'software', 'web', 'specialist', 'consultant']);

// 0..1: best share of a target title's distinctive words found in the job title.
export function titleRelevance(jobTitle, targetTitles = []) {
  const job = new Set(titleTokens(jobTitle));
  let best = 0;
  for (const target of targetTitles) {
    const all = titleTokens(target);
    const specific = all.filter((w) => !GENERIC.has(w));
    const words = specific.length ? specific : all;
    if (!words.length) continue;
    best = Math.max(best, words.filter((w) => job.has(w)).length / words.length);
  }
  return best;
}

// ---------------------------------------------------------------- preferred locations

const CITY_ALIASES = [
  ['bengaluru', 'bangalore'], ['gurugram', 'gurgaon'], ['mumbai', 'bombay'], ['chennai', 'madras'], ['kolkata', 'calcutta'],
  ['delhi', 'new delhi', 'ncr', 'delhi ncr'], ['noida', 'greater noida'],
];
const INDIA_PLACES = [
  'india', 'bengaluru', 'bangalore', 'hyderabad', 'pune', 'chennai', 'mumbai', 'gurugram', 'gurgaon', 'noida', 'delhi', 'kolkata',
  'ahmedabad', 'jaipur', 'indore', 'kochi', 'coimbatore', 'chandigarh', 'mohali', 'bhopal', 'nagpur', 'lucknow', 'thiruvananthapuram',
  'trivandrum', 'vadodara', 'surat', 'mysuru', 'mysore', 'bhubaneswar', 'visakhapatnam',
];
// A remote job tied to one of these regions is not open to someone elsewhere.
const OTHER_REGIONS = /\b(us|u\.s\.|usa|united states|california|texas|new york|washington|massachusetts|colorado|illinois|georgia|florida|virginia|oregon|seattle|san francisco|boston|chicago|austin|denver|atlanta|canada|americas?|amer|north america|latam|latin america|south america|brazil|mexico|argentina|colombia|europe|emea|eu|uk|united kingdom|ireland|germany|france|spain|portugal|italy|netherlands|poland|romania|sweden|switzerland|israel|africa|australia|new zealand|anz|japan|korea|china|philippines|vietnam|indonesia|malaysia|singapore|uae|dubai|saudi)\b/;
const OPEN_REGIONS = /\b(india|apac|asia|asia pacific|worldwide|anywhere|global|international)\b/;

const lower = (s) => String(s ?? '').toLowerCase();
const has = (text, word) => new RegExp(`(^|[^a-z])${esc(word)}([^a-z]|$)`).test(text);

/**
 * Does the job's location fit the preferred locations? No preference = everything fits.
 * "Remote" in the preferences accepts remote jobs unless they are limited to another region
 * ("Remote - US"); "India" accepts any Indian city.
 */
export function locationFits(job, preferred = []) {
  const wants = preferred.map(lower).map((w) => w.trim()).filter(Boolean);
  if (!wants.length) return true;
  const where = lower(job.location);
  const remote = job.workMode === 'remote' || /\bremote\b|work from home|\bwfh\b/.test(where);

  const places = new Set();
  for (const w of wants) {
    if (/^remote\b/.test(w)) continue;
    places.add(w);
    for (const group of CITY_ALIASES) if (group.includes(w)) group.forEach((g) => places.add(g));
    if (w === 'india') INDIA_PLACES.forEach((p) => places.add(p));
  }
  if ([...places].some((p) => has(where, p))) return true;

  const wantsRemote = wants.some((w) => /^remote\b/.test(w));
  if (!wantsRemote || !remote) return false;
  // "Remote - Estonia", "Remote, AMER", or "(Japan, Singapore)" in the title: remote, but only from there.
  const inTitle = (String(job.title ?? '').match(/\(([^)]*)\)/g) ?? []).join(' ').toLowerCase();
  if (OPEN_REGIONS.test(where)) return !OTHER_REGIONS.test(inTitle) || OPEN_REGIONS.test(inTitle);
  if (OTHER_REGIONS.test(`${where} ${inTitle}`)) return false;
  const rest = where.replace(/\bremote\b|work from home|\bwfh\b|\b(fully|100%|first|friendly|only|position|role|based|hybrid|global)\b|[^a-z]+/g, '');
  return rest === '';
}

// ---------------------------------------------------------------- role family and years in the title

// Jobs that say "engineer" or "developer" but are a different line of work.
const OFF_TRACK = /\b(support|security|secops|cyber|sales|salesforce|servicenow|sap|solutions? (engineer|architect|consultant)|pre-?sales|demo engineering|data scien\w*|scientist|research\w*|machine learning|ml engineer|qa|quality|test(ing|er)?|sdet|android|ios|mobile|embedded|firmware|hardware|electrical|mechanical|network(ing)?|site reliability|sre|devops|database administrator|dba|designer|ux|product manager|manager|director|recruit\w*|account\w*|marketing|analyst|consultant|technical writer|technical services|it operations|helpdesk|desktop)\b/i;

/** The role family that makes the job a different line of work, or null. A target title naming it keeps it. */
export function offTrackTitle(jobTitle, targetTitles = []) {
  const m = String(jobTitle ?? '').match(OFF_TRACK);
  if (!m) return null;
  const word = m[0].toLowerCase();
  return targetTitles.some((t) => String(t).toLowerCase().includes(word)) ? null : m[0];
}

/** Years named in a title: "Java Developer_6 to 9yrs", "Backend Engineer (5+ years)". */
export function titleYears(title) {
  const m = String(title ?? '').match(/(\d{1,2})\s*(?:\+|(?:-|–|to)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?)\b/i);
  return m ? { min: Number(m[1]), max: m[2] ? Number(m[2]) : undefined, text: m[0] } : null;
}
