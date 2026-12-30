import { httpError } from './errors.js';

/*
 * A small request validator (no dependency). A rule describes one value:
 *   { type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'date', ...options }
 * Options: optional, nullable, min/max (length for strings/arrays, value for numbers), integer,
 * enum, format ('url' | 'email' | 'slug'), items (array rule), props (object rules, unknown keys ignored).
 * Validation only checks; it never rewrites the request, so controllers keep working as before.
 */

const FORMATS = {
  url: (s) => {
    try {
      return /^https?:$/.test(new URL(s).protocol);
    } catch {
      return false;
    }
  },
  email: (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),
  slug: (s) => /^[a-z0-9][a-z0-9._-]*$/i.test(s),
  day: (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toJSON()?.slice(0, 10) === s,
  objectId: (s) => /^[a-f0-9]{24}$/i.test(s),
};
const FORMAT_TEXT = { url: 'a full http(s) link', email: 'an email address', slug: 'a board name like "stripe"', day: 'a day like 2026-12-30', objectId: 'an id' };

// "totalExperienceYears" → "total experience years", so messages read as plain English.
const words = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

function problem(rule, value, label) {
  if (value === undefined) return rule.optional ? null : `${label} is required`;
  if (value === null) return rule.nullable || rule.optional ? null : `${label} is required`;

  switch (rule.type) {
    case 'string': {
      if (typeof value !== 'string') return `${label} must be text`;
      // Empty text is "not given" for optional fields with a format (a blank LinkedIn box is fine).
      if (rule.format && value.trim() === '' && rule.optional) return null;
      if (rule.min && value.trim().length < rule.min) return `${label} must be at least ${rule.min} characters`;
      if (rule.max && value.length > rule.max) return `${label} must be at most ${rule.max} characters`;
      if (rule.enum && !rule.enum.includes(value)) return `${label} must be one of: ${rule.enum.join(', ')}`;
      if (rule.format && !FORMATS[rule.format](value.trim())) return `${label} must be ${FORMAT_TEXT[rule.format]}`;
      return null;
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${label} must be a number`;
      if (rule.integer && !Number.isInteger(value)) return `${label} must be a whole number`;
      if (rule.min !== undefined && value < rule.min) return `${label} must be at least ${rule.min}`;
      if (rule.max !== undefined && value > rule.max) return `${label} must be at most ${rule.max}`;
      return null;
    }
    case 'boolean':
      return typeof value === 'boolean' ? null : `${label} must be true or false`;
    case 'date':
      if (value === '' && rule.nullable) return null;
      return (typeof value === 'string' || typeof value === 'number') && !Number.isNaN(new Date(value).getTime())
        ? null
        : `${label} must be a date`;
    case 'array': {
      if (!Array.isArray(value)) return `${label} must be a list`;
      if (rule.min && value.length < rule.min) return `${label} needs at least ${rule.min} item${rule.min > 1 ? 's' : ''}`;
      if (rule.max && value.length > rule.max) return `${label} can have at most ${rule.max} items`;
      for (let i = 0; i < value.length; i++) {
        const p = problem(rule.items, value[i], `${label} item ${i + 1}`);
        if (p) return p;
      }
      return null;
    }
    case 'object': {
      if (typeof value !== 'object' || Array.isArray(value)) return `${label} must be an object`;
      for (const [key, sub] of Object.entries(rule.props ?? {})) {
        const p = problem(sub, value[key], label === 'body' ? words(key) : `${label}, ${words(key)}`);
        if (p) return p;
      }
      return rule.check?.(value) ?? null;
    }
    default:
      return `${label} has an unknown rule`;
  }
}

/** Throws a 400 VALIDATION_ERROR with the first problem found. */
export function check(rule, value, label = 'body') {
  const p = problem(rule, value, label);
  if (p) throw httpError(400, p.charAt(0).toUpperCase() + p.slice(1), 'VALIDATION_ERROR');
}

/** Middleware: validates the JSON body against an object rule. A missing body counts as {}. */
export const body = (props, extra = {}) => (req, _res, next) => {
  try {
    check({ type: 'object', props, ...extra }, req.body ?? {}, 'body');
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Middleware: validates the query string. Query values arrive as text, so number rules accept numeric
 * text and empty values count as "not given".
 */
export const query = (props) => (req, _res, next) => {
  try {
    for (const [key, rule] of Object.entries(props)) {
      let value = req.query[key];
      if (Array.isArray(value)) throw httpError(400, `Give ${key} only once`, 'VALIDATION_ERROR');
      if (value === '') value = undefined;
      if (rule.type === 'number' && value !== undefined) value = /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
      check({ ...rule, optional: true }, value, words(key));
    }
    next();
  } catch (err) {
    next(err);
  }
};

/** router.param handler: rejects ids that are not MongoDB ObjectIds before any controller runs. */
export const objectIdParam = (_req, _res, next, value) =>
  /^[a-f0-9]{24}$/i.test(value) ? next() : next(httpError(400, `"${String(value).slice(0, 40)}" is not a valid id`, 'INVALID_ID'));

// Shorthands for rules.
export const t = {
  str: (o = {}) => ({ type: 'string', ...o }),
  num: (o = {}) => ({ type: 'number', ...o }),
  bool: (o = {}) => ({ type: 'boolean', ...o }),
  date: (o = {}) => ({ type: 'date', ...o }),
  list: (items, o = {}) => ({ type: 'array', items, ...o }),
  obj: (props, o = {}) => ({ type: 'object', props, ...o }),
};
