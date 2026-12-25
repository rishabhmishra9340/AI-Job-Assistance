import { AsyncLocalStorage } from 'node:async_hooks';
import { env } from '../config/env.js';

/*
 * Keeps demo visitors apart. In the public demo every document carries the `tenant` it belongs to, and this
 * plugin adds that tenant to every read, change and delete. The rest of the app doesn't know about it.
 *
 * The rule is "closed by default": a query with no visitor attached throws, instead of touching everyone's data.
 * In normal use (your own computer, one person) none of this is active and the database looks as it always did.
 */
const context = new AsyncLocalStorage();

/** Runs `fn` as this visitor: { tenant, expiresAt }. */
export const runAsTenant = (visitor, fn) => context.run(visitor, fn);

function current() {
  const visitor = context.getStore();
  if (!visitor) throw new Error('Database used without a demo visitor');
  return visitor;
}

/** For in-memory state that must not be shared between visitors. */
export const tenantKey = () => (env.demo ? current().tenant : 'local');

const UNSUPPORTED = ['estimatedDocumentCount', 'bulkWrite', 'insertMany'];

export function tenantPlugin(schema) {
  if (!env.demo) return;
  schema.add({
    tenant: { type: String, required: true, immutable: true, index: true },
    expiresAt: { type: Date, required: true, immutable: true },
  });
  schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB deletes the visitor's data by itself

  schema.pre('validate', function stamp() {
    if (this.isNew) this.set(current());
  });
  schema.pre(/^(find|count|distinct|update|delete|replace)/, { query: true, document: false }, function scope() {
    const { tenant, expiresAt } = current();
    this.where({ tenant });
    if (this.getOptions().upsert) {
      const update = this.getUpdate() ?? {};
      this.setUpdate({ ...update, $setOnInsert: { ...update.$setOnInsert, expiresAt } });
    }
  });
  schema.pre('aggregate', function scope() {
    this.pipeline().unshift({ $match: { tenant: current().tenant } });
  });
  for (const name of UNSUPPORTED) {
    schema.static(name, () => { throw new Error(`${name} is not available in the demo`); });
  }
}

/** A unique index: across the whole database normally, per visitor in the demo. */
export const uniqueIndex = (schema, fields, options = {}) =>
  schema.index(env.demo ? { tenant: 1, ...fields } : fields, { ...options, unique: true });
