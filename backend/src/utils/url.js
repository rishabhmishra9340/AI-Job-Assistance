import crypto from 'node:crypto';

const TRACKING = /^(utm_.*|ref|referrer|source|src|gh_src|lever-source.*|lever-origin|trk|trackingid|fbclid|gclid|mc_cid|mc_eid|_hs.*)$/i;

// Canonical form used for de-duplication. Keeps meaningful params (e.g. Greenhouse's gh_jid).
export function normalizeUrl(raw) {
  const u = new URL(raw);
  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
  u.protocol = 'https:';
  const kept = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
  u.search = new URLSearchParams(kept).toString();
  u.pathname = u.pathname.replace(/\/+$/, '') || '/';
  return u.toString();
}

export const normalizeText = (s = '') =>
  s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9+#.]+/g, ' ').trim();

// Second identifier: the same posting syndicated under different URLs.
export const jobFingerprint = ({ company, title, location }) =>
  crypto.createHash('sha1').update([company, title, location].map(normalizeText).join('|')).digest('hex');

// Sites whose terms forbid automated access, or that require a login to view jobs
// (matches every country domain: in.linkedin.com, indeed.co.uk, naukri.com ...).
const BLOCKED = new Set(['linkedin', 'naukri', 'indeed', 'glassdoor']);
export const isBlockedHost = (hostname) => hostname.toLowerCase().split('.').some((label) => BLOCKED.has(label));
