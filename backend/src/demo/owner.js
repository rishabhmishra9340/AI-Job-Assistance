import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { env } from '../config/env.js';
import { asyncHandler, httpError } from '../utils/errors.js';

/*
 * The owner's own account on the public site. There is one owner and one password (OWNER_PASSWORD); without it
 * nobody can sign in. The owner's data lives beside the demo visitors' under its own tenant, and never expires.
 */
const COOKIE = 'owner_session';
const DAYS = 30;
const WINDOW_MS = 15 * 60_000;
const TRIES_PER_ADDRESS = 5;
const TRIES_TOTAL = 50;

const sessionSchema = new mongoose.Schema({ tokenHash: { type: String, required: true, unique: true }, expiresAt: { type: Date, required: true } });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const OwnerSession = mongoose.model('OwnerSession', sessionSchema);

// Keyed with the password, so changing the password signs every device out.
const hash = (token) => crypto.createHmac('sha256', env.ownerPassword).update(token).digest('hex');
const digest = (text) => crypto.createHash('sha256').update(text).digest();
const isPassword = (given) => crypto.timingSafeEqual(digest(given), digest(env.ownerPassword));

const readCookie = (req) => {
  const found = String(req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  const token = found?.slice(COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
};

export const ownerSignInOn = () => Boolean(env.demo && env.ownerPassword);

export async function isOwner(req) {
  const token = ownerSignInOn() && readCookie(req);
  return Boolean(token && (await OwnerSession.exists({ tokenHash: hash(token), expiresAt: { $gt: new Date() } })));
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
  if (!ownerSignInOn()) throw httpError(404, 'Signing in is not set up on this copy.');
  checkTries(req.ip);
  const given = req.body?.password;
  if (typeof given !== 'string' || !isPassword(given)) {
    misses.push({ at: Date.now(), address: req.ip });
    throw httpError(401, 'That password is not right.', 'WRONG_PASSWORD');
  }
  const token = crypto.randomBytes(32).toString('base64url');
  await OwnerSession.create({ tokenHash: hash(token), expiresAt: new Date(Date.now() + DAYS * 864e5) });
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: DAYS * 864e5 });
  res.status(201).json({ owner: true });
}));

ownerRoutes.delete('/', asyncHandler(async (req, res) => {
  const token = ownerSignInOn() && readCookie(req);
  if (token) await OwnerSession.deleteOne({ tokenHash: hash(token) });
  res.clearCookie(COOKIE, cookieOptions(req));
  res.json({ owner: false });
}));
