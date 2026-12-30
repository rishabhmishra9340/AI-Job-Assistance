import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { env } from '../config/env.js';
import { OWNER, friendTenant } from './tenant.js';
import { asyncHandler, httpError } from '../utils/errors.js';

/*
 * The accounts on the public site: the owner (OWNER_PASSWORD) and friends (FRIEND_ACCOUNTS). They are set only by
 * whoever runs the site; nobody can sign up. Each account's data has its own tenant and never expires, and no
 * account can reach another's.
 */
const COOKIE = 'owner_session';
const DAYS = 30;
const WINDOW_MS = 15 * 60_000;
const TRIES_PER_ADDRESS = 5;
const TRIES_TOTAL = 50;

const sessionSchema = new mongoose.Schema({ tokenHash: { type: String, required: true, unique: true }, expiresAt: { type: Date, required: true } });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const OwnerSession = mongoose.model('OwnerSession', sessionSchema);

// `key` goes into every session: changing a password, or removing an account, signs its devices out.
const ACCOUNTS = !env.demo ? [] : [
  ...(env.ownerPassword ? [{ name: 'owner', password: env.ownerPassword, key: env.ownerPassword, person: OWNER }] : []),
  ...env.friends.map(({ name, password }) => ({ name, password, key: `${name}\n${password}`, person: friendTenant(name) })),
];
const hash = (token, { key }) => crypto.createHmac('sha256', key).update(token).digest('hex');
const digest = (text) => crypto.createHash('sha256').update(text).digest();
const isPassword = (given, account) => crypto.timingSafeEqual(digest(given), digest(account?.password ?? crypto.randomBytes(32).toString('hex'))) && Boolean(account);

const readCookie = (req) => {
  const found = String(req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  const token = found?.slice(COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
};

export const signInOn = () => ACCOUNTS.length > 0;

/** The account this browser is signed in to: { name, person }, or null. */
export async function signedInAs(req) {
  const token = signInOn() && readCookie(req);
  if (!token) return null;
  const byHash = new Map(ACCOUNTS.map((a) => [hash(token, a), a]));
  const session = await OwnerSession.findOne({ tokenHash: { $in: [...byHash.keys()] }, expiresAt: { $gt: new Date() } }).lean();
  return session ? byHash.get(session.tokenHash) : null;
}

// Wrong passwords in the last 15 minutes (kept in memory only).
let misses = [];
export const resetSignInLimits = () => { misses = []; };
function checkTries(address) {
  const now = Date.now();
  misses = misses.filter((m) => now - m.at < WINDOW_MS);
  const mine = misses.filter((m) => m.address === address);
  if (mine.length < TRIES_PER_ADDRESS && misses.length < TRIES_TOTAL) return;
  const oldest = mine.length >= TRIES_PER_ADDRESS ? mine[0] : misses[0];
  throw Object.assign(httpError(429, 'Too many wrong passwords. Wait 15 minutes, then try again.', 'SIGN_IN_LIMIT'), { retryAfter: Math.ceil((oldest.at + WINDOW_MS - now) / 1000) });
}

const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });

export const ownerRoutes = Router();

ownerRoutes.post('/', asyncHandler(async (req, res) => {
  if (!signInOn()) throw httpError(404, 'Signing in is not set up on this copy.');
  checkTries(req.ip);
  const given = req.body?.password;
  const name = req.body?.username ?? 'owner';
  const account = typeof name === 'string' ? ACCOUNTS.find((a) => a.name === name.trim().toLowerCase()) : undefined;
  if (typeof given !== 'string' || !isPassword(given, account)) {
    misses.push({ at: Date.now(), address: req.ip });
    throw httpError(401, 'That name or password is not right.', 'WRONG_PASSWORD');
  }
  const token = crypto.randomBytes(32).toString('base64url');
  await OwnerSession.create({ tokenHash: hash(token, account), expiresAt: new Date(Date.now() + DAYS * 864e5) });
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: DAYS * 864e5 });
  res.status(201).json({ owner: true });
}));

ownerRoutes.delete('/', asyncHandler(async (req, res) => {
  const token = signInOn() && readCookie(req);
  if (token) await OwnerSession.deleteOne({ tokenHash: { $in: ACCOUNTS.map((a) => hash(token, a)) } });
  res.clearCookie(COOKIE, cookieOptions(req));
  res.json({ owner: false });
}));
