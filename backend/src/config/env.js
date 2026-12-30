// All environment settings in one place. Values come from backend/.env (loaded by `node --env-file`).
import { fileURLToPath } from 'node:url';
const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const list = (v, d) => (v || d).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

// DEMO_MODE=true turns this into the public demo: sample data only, one private copy per visitor.
// Everything paid, or that reaches other websites or this computer's programs, is forced off (see src/demo/).
const demo = process.env.DEMO_MODE === 'true';
// Render gives every web service its public name here.
const publicHost = (process.env.RENDER_EXTERNAL_HOSTNAME || '').toLowerCase();

// The owner's password on the public site. A short one is refused at the start: this is all that protects the data.
const ownerPassword = process.env.OWNER_PASSWORD || '';
if (demo && ownerPassword && ownerPassword.length < 12) throw new Error('OWNER_PASSWORD must have at least 12 characters');

// Friends with an account of their own: "amit:his-long-password, neha:her-long-password".
// Mistakes stop the start with a message that names the account but never shows a password.
const friends = !demo ? [] : (process.env.FRIEND_ACCOUNTS || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean).map((entry, i, all) => {
  const colon = entry.indexOf(':');
  const name = entry.slice(0, colon).trim().toLowerCase();
  const password = entry.slice(colon + 1).trim();
  if (colon < 1 || !/^[a-z0-9_-]{2,30}$/.test(name)) throw new Error(`FRIEND_ACCOUNTS: entry ${i + 1} must look like name:password, with only letters, numbers, - and _ in the name, and no comma in the password`);
  if (name === 'owner' || all.slice(0, i).some((e) => e.split(':')[0].trim().toLowerCase() === name)) throw new Error(`FRIEND_ACCOUNTS: the name "${name}" is already taken`);
  if (password.length < 12) throw new Error(`FRIEND_ACCOUNTS: the password of "${name}" must have at least 12 characters`);
  return { name, password };
});

export const env = {
  demo,
  friends,
  ownerPassword,
  // This computer, but with the owner's data on the public site's database (see scripts/go-online.mjs).
  onlineData: !demo && process.env.ONLINE_DATA === 'true',
  demoMinutes: num(process.env.DEMO_MINUTES, 60),
  demoMaxVisitors: num(process.env.DEMO_MAX_VISITORS, 150),
  demoStartsPer10Min: num(process.env.DEMO_STARTS_PER_10_MIN, 20), // everyone together
  demoStartsPerAddress: num(process.env.DEMO_STARTS_PER_ADDRESS, 5), // one address, per 10 minutes
  demoMaxChanges: num(process.env.DEMO_MAX_CHANGES, 400), // per visitor
  demoMaxJobs: num(process.env.DEMO_MAX_JOBS, 60), // per visitor
  port: num(process.env.PORT, 5000),
  // Only this computer can reach the API by default. Set HOST (e.g. 0.0.0.0) to open it up, and then list
  // the names you will use in ALLOWED_HOSTS (e.g. "192.168.1.20,mylaptop.local").
  host: process.env.HOST || '127.0.0.1',
  allowedHosts: [...list(process.env.ALLOWED_HOSTS, ''), publicHost].filter(Boolean),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai-job-assistant',
  // Web pages allowed to call the API (comma-separated). Other websites are refused.
  clientOrigins: list(process.env.CLIENT_ORIGIN, 'http://localhost:5173,http://127.0.0.1:5173'),
  // free (default): rules only, no API and no cost. claude: the Claude API (needs ANTHROPIC_API_KEY, paid).
  aiMode: process.env.AI_MODE === 'claude' && !demo ? 'claude' : 'free',
  claudeModel: process.env.CLAUDE_MODEL || 'claude-opus-5-5',
  adzuna: { appId: process.env.ADZUNA_APP_ID, appKey: process.env.ADZUNA_APP_KEY },
  discoveryCron: demo ? '' : process.env.DISCOVERY_CRON || '',
  autoMatch: process.env.AUTO_MATCH === 'true',
  discoveryMaxAgeDays: num(process.env.DISCOVERY_MAX_AGE_DAYS, 45),
  matchConcurrency: num(process.env.MATCH_CONCURRENCY, 3),
  matchBatchLimit: num(process.env.MATCH_BATCH_LIMIT, 50),
  // The assistant browser's own Chrome profile (logins made in that window are kept here). Excluded from Git.
  browserProfileDir: process.env.BROWSER_PROFILE_DIR || fileURLToPath(new URL('../../.browser-profile', import.meta.url)),
  browserHeadless: process.env.BROWSER_HEADLESS === 'true', // for automated tests only; normally visible
};
