import crypto from 'node:crypto';
import { Router } from 'express';
import DemoVisitor from './DemoVisitor.js';
import { runAsTenant } from './tenant.js';
import { signedInAs, signInOn } from './owner.js';
import { seedVisitor, removeVisitorData } from './seed.js';
import { env } from '../config/env.js';
import { asyncHandler, httpError } from '../utils/errors.js';

/*
 * The public demo: who may come in, and what they may do.
 * Every visitor gets a private copy of sample data, reached only through an HttpOnly cookie, for one hour.
 */
const COOKIE = 'demo_session';
const WINDOW_MS = 10 * 60_000;
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

const readCookie = (req) => {
  const found = String(req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  const token = found?.slice(COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
};

// The TTL index can take a minute or two to delete, so expiry is always checked here as well.
const findVisitor = (token) => (token ? DemoVisitor.findOne({ tokenHash: hash(token), expiresAt: { $gt: new Date() } }).lean() : null);

// Everything a visitor may change. Anything not listed is refused, so a new route is closed until it is added.
const ID = '[a-f0-9]{24}';
const ALLOWED = [
  ['PUT', '/profile'],
  ['PUT', '/profile/preferences'],
  ['PUT', '/profile/writing'],
  ['POST', '/jobs/discover'],
  ['POST', '/jobs/import-text'],
  ['POST', '/jobs/match'],
  ['POST', `/jobs/${ID}/match`],
  ['PATCH', `/jobs/${ID}`],
  ['POST', `/jobs/${ID}/application`],
  ['PATCH', `/applications/${ID}`],
  ['DELETE', `/applications/${ID}`],
  ['POST', `/applications/${ID}/(generate|answers|tailor-resume|tailored-file|approve|applied)`],
  ['PUT', `/applications/${ID}/package`],
  ['DELETE', `/applications/${ID}/tailored-file`],
  ['POST', '/queue'],
  ['POST', '/queue/(best|answer|tailor|approve|next)'],
  ['POST', `/queue/${ID}/(done|skip|requeue)`],
  ['DELETE', `/queue/(finished|${ID})`],
  ['PUT', '/outreach/settings'],
  ['POST', `/outreach/jobs/${ID}(/contacts)?`],
  ['DELETE', `/outreach/(jobs|contacts)/${ID}`],
  ['PATCH', `/outreach/contacts/${ID}`],
  ['POST', `/outreach/contacts/${ID}/(sent|undo)`],
].map(([method, path]) => [method, new RegExp(`^${path}$`, 'i')]);

export const isAllowed = (method, path) =>
  ['GET', 'HEAD', 'OPTIONS'].includes(method) || ALLOWED.some(([m, rx]) => m === method && rx.test(path.replace(/\/+$/, '')));

// Starts in the last 10 minutes: for everyone together, and per address (kept in memory only, never stored).
let starts = [];
function checkStartLimits(address) {
  const now = Date.now();
  starts = starts.filter((s) => now - s.at < WINDOW_MS);
  const mine = starts.filter((s) => s.address === address);
  if (mine.length >= env.demoStartsPerAddress || starts.length >= env.demoStartsPer10Min) {
    const oldest = mine.length >= env.demoStartsPerAddress ? mine[0] : starts[0];
    throw Object.assign(httpError(429, 'Many people are starting the demo right now. Please try again in a few minutes.', 'DEMO_BUSY'), {
      retryAfter: Math.ceil((oldest.at + WINDOW_MS - now) / 1000),
    });
  }
  starts.push({ at: now, address });
}
export const resetStartLimits = () => { starts = []; };

const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });

export const demoRoutes = Router();

demoRoutes.get('/', asyncHandler(async (req, res) => {
  if (!env.demo) return res.json({ enabled: false });
  const account = await signedInAs(req);
  const owner = Boolean(account); // has an account here: the owner or a friend
  const visitor = owner ? null : await findVisitor(readCookie(req));
  res.json({ enabled: true, active: Boolean(visitor), expiresAt: visitor?.expiresAt ?? null, minutes: env.demoMinutes, owner, ...(account && { account: account.name }), canSignIn: signInOn() });
}));

if (env.demo) {
  demoRoutes.post('/', asyncHandler(async (req, res) => {
    const existing = await findVisitor(readCookie(req));
    if (existing) return res.json({ enabled: true, active: true, expiresAt: existing.expiresAt, minutes: env.demoMinutes });

    checkStartLimits(req.ip);
    if ((await DemoVisitor.countDocuments({ expiresAt: { $gt: new Date() } })) >= env.demoMaxVisitors) {
      throw httpError(503, 'The demo is full right now. Please try again in a little while.', 'DEMO_FULL');
    }
    const token = crypto.randomBytes(32).toString('base64url');
    const visitor = { tenant: crypto.randomUUID(), expiresAt: new Date(Date.now() + env.demoMinutes * 60_000) };
    try {
      await runAsTenant(visitor, seedVisitor);
      // The way in is created last, so nobody ever sees a half-made demo.
      await DemoVisitor.create({ ...visitor, tokenHash: hash(token) });
    } catch (err) {
      await runAsTenant(visitor, removeVisitorData).catch(() => {});
      throw err;
    }
    res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: env.demoMinutes * 60_000 });
    res.status(201).json({ enabled: true, active: true, expiresAt: visitor.expiresAt, minutes: env.demoMinutes });
  }));

  // "Start over" / "Leave": removes this visitor's copy straight away.
  demoRoutes.delete('/', asyncHandler(async (req, res) => {
    const visitor = await findVisitor(readCookie(req));
    if (visitor) {
      await DemoVisitor.deleteOne({ _id: visitor._id });
      await runAsTenant({ tenant: visitor.tenant, expiresAt: visitor.expiresAt }, removeVisitorData);
    }
    res.clearCookie(COOKIE, cookieOptions(req));
    res.json({ enabled: true, active: false });
  }));
}

/** In front of every other API route: finds the account or the visitor, checks the action, and runs it as that person. */
export const demoGate = asyncHandler(async (req, _res, next) => {
  if (!env.demo) return next();
  const account = await signedInAs(req);
  if (account) return runAsTenant(account.person, next);
  const visitor = await findVisitor(readCookie(req));
  if (!visitor) throw httpError(401, 'Your demo has ended. Start a new one to continue.', 'DEMO_ENDED');
  if (!isAllowed(req.method, req.path)) throw httpError(403, 'This is turned off in the demo. It works in the full version.', 'DEMO_OFF');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    // Counted in one step, so many requests at once can't slip past the limit.
    const { modifiedCount } = await DemoVisitor.updateOne({ _id: visitor._id, changes: { $lt: env.demoMaxChanges } }, { $inc: { changes: 1 } });
    if (!modifiedCount) throw httpError(429, 'You have made a lot of changes! Start a new demo to continue.', 'DEMO_LIMIT');
  }
  runAsTenant({ tenant: visitor.tenant, expiresAt: visitor.expiresAt }, next);
});
