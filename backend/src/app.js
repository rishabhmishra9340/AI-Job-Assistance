import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import routes from './routes/index.js';
import { toClientError } from './services/claude.service.js';
import { codeFor, httpError } from './utils/errors.js';
import { demoRoutes, demoGate } from './demo/demo.routes.js';
import { ownerRoutes } from './demo/owner.js';

const app = express();
app.disable('x-powered-by');
if (env.demo) app.set('trust proxy', 1); // the hosting service's own proxy: gives the visitor's address and https

app.use((_req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  next();
});

// Before the Host check: a hosting service checks this from inside its own network.
app.get('/api/health', (_req, res) => res.json({ data: { ok: true } }));

// This API holds your resume and personal details, and calls a paid API. Binding to 127.0.0.1 keeps other
// computers out, but any website open in your browser can still send requests to it. So:
// - the Host header must be this computer (or an ALLOWED_HOSTS name): this defeats DNS rebinding, where a
//   website points its own name at 127.0.0.1 to read your data;
// - requests that change something must not come from another website's page (checked via Origin).
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
app.use((req, _res, next) => {
  const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
  if (!LOCAL_HOSTS.has(host) && !env.allowedHosts.includes(host)) {
    return next(httpError(403, `Host "${host}" is not allowed. Add it to ALLOWED_HOSTS in backend/.env if you use it on purpose.`, 'FORBIDDEN_HOST'));
  }
  const origin = req.headers.origin?.toLowerCase();
  // The built screens are served by this same server, so its own address is always fine (Host was checked above).
  const sameOrigin = origin === `http://${req.headers.host}`.toLowerCase() || origin === `https://${req.headers.host}`.toLowerCase();
  if (origin && !sameOrigin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !env.clientOrigins.includes(origin)) {
    return next(httpError(403, 'Requests from other websites are not allowed.', 'FORBIDDEN_ORIGIN'));
  }
  next();
});
app.use(cors({ origin: env.clientOrigins }));

// One response shape for the whole API: success → { data }, failure → { error: { message, code } }.
// Controllers keep calling res.json(result); this wraps it, so none of them needed rewriting.
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store'); // personal data: never kept by a browser or proxy
  const send = res.json.bind(res);
  res.json = (body) => send(res.statusCode < 400 ? { data: body ?? null } : body);
  next();
});

app.use(express.json({ limit: env.demo ? '100kb' : '2mb' }));

app.use('/api/demo', demoRoutes);
app.use('/api/session', ownerRoutes);
app.use('/api', demoGate, routes);
app.use('/api', (req, _res, next) => next(Object.assign(new Error(`No API route for ${req.method} ${req.path}`), { status: 404 })));

// The built screens (frontend/dist), when they exist: one address for everything. In development Vite serves them.
const dist = fileURLToPath(new URL('../../frontend/dist', import.meta.url));
if (existsSync(dist)) {
  app.use('/assets', express.static(`${dist}/assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(dist, { maxAge: 0 }));
}

/** Errors from Express, body parsing, uploads and Mongoose, as { status, message, code } a user can act on. */
function describe(rawErr) {
  const err = toClientError(rawErr);
  if (err.type === 'entity.parse.failed') return { status: 400, message: 'The request body is not valid JSON.', code: 'INVALID_JSON' };
  if (err.type === 'entity.too.large') return { status: 413, message: 'The request is too large.', code: 'TOO_LARGE' };
  if (err.name === 'MulterError') {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'The file is larger than 5 MB.' : `Upload problem: ${err.message}`;
    return { status: 400, message, code: err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR' };
  }
  // busboy (multer's parser) throws plain Errors for a broken upload form, e.g. "Malformed part header"
  // for a file name with control characters. That is the request's fault, not a server failure.
  if (!err.status && /[\\/]busboy[\\/]/.test(String(err.stack))) {
    return { status: 400, message: 'The upload could not be read. Try choosing the file again.', code: 'UPLOAD_ERROR' };
  }
  if (!err.status && (err.name === 'ValidationError' || err.name === 'CastError')) {
    return { status: 400, message: err.message, code: 'VALIDATION_ERROR' };
  }
  const status = err.status ?? 500;
  // Unknown failures never leak internals to the client; they are logged below.
  const message = status >= 500 && !err.status ? 'Internal server error' : err.message;
  return { status, message, code: err.status && typeof err.code === 'string' ? err.code : codeFor(status), retryAfter: err.retryAfter };
}

/**
 * Server-side log line for failures. Only the route (no query string), status, code and the error's own
 * message and stack: never request bodies, stored documents or SDK response objects, which can hold
 * personal data. Expected errors (4xx, and 5xx we raised on purpose) get one line, without a stack.
 */
function logFailure(req, status, code, rawErr) {
  const where = `${req.method} ${req.originalUrl.split('?')[0]}`;
  console.error(`[${new Date().toISOString()}] ${where} → ${status} ${code}: ${String(rawErr?.message ?? rawErr).slice(0, 300)}`);
  if (!rawErr?.status) console.error(String(rawErr?.stack ?? '').split('\n').slice(1, 6).join('\n'));
}

// Central error handler: every controller and middleware forwards errors here.
app.use((rawErr, req, res, _next) => {
  const { status, message, code, retryAfter } = describe(rawErr);
  if (status >= 500) logFailure(req, status, code, rawErr);
  if (retryAfter) res.set('Retry-After', String(retryAfter));
  res.status(status).json({ error: { message, code } });
});

export default app;
