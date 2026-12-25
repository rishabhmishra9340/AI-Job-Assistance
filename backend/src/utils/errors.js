// An error whose message is safe to show the user, with an HTTP status and a machine-readable code.
export const httpError = (status, message, code) => Object.assign(new Error(message), { status, ...(code && { code }) });

// Default codes by status, for errors that don't set their own.
const CODES = {
  400: 'BAD_REQUEST',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'TOO_LARGE',
  422: 'UNPROCESSABLE',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  501: 'NOT_AVAILABLE',
  502: 'UPSTREAM_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};
export const codeFor = (status) => CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST');

// Wraps an async controller so thrown errors reach the central error handler.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
