import { AsyncLocalStorage } from 'node:async_hooks';
import { env } from '../config/env.js';

/*
 * Keeps people apart in the public site's database: every demo visitor, the owner, and each friend. Every document carries the
 * `tenant` it belongs to, and this plugin adds that tenant to every read, change and delete.
 *
 * The rule is "closed by default": a query with no visitor attached throws, instead of touching everyone's data.
 * On your own computer with its own database none of this is active. With ONLINE_DATA=true your computer uses the
 * public site's database, always as the owner.
 */
const context = new AsyncLocalStorage();
const shared = env.demo || env.onlineData; // the database holds more than one person's data

export const OWNER = { tenant: 'owner' }; // no expiresAt: never deleted by itself
export const friendTenant = (name) => ({ tenant: `friend:${name}` }); // the same; a visitor's tenant is a random id
const isAccount = (tenant) => tenant === OWNER.tenant || String(tenant).startsWith('friend:');

/** Runs `fn` as this visitor ({ tenant, expiresAt }), or as someone with an account. */
export const runAsTenant = (visitor, fn) => context.run(visitor, fn);

function current() {
  const visitor = context.getStore() ?? (env.onlineData ? OWNER : null);
  if (!visitor) throw new Error('Database used without a demo visitor');
  return visitor;
}

/** For in-memory state that must not be shared between visitors. */
export const tenantKey = () => (shared ? current().tenant : 'local');

/** True for a demo visitor: sample data and limits apply. False for the owner and friends, and on your own computer. */
export const isVisitor = () => env.demo && !isAccount(current().tenant);

const UNSUPPORTED = ['estimatedDocumentCount', 'bulkWrite', 'insertMany'];

export function tenantPlugin(schema) {
  if (!shared) return;
  schema.add({
    tenant: { type: String, required: true, immutable: true, index: true },
    expiresAt: { type: Date, required() { return !isAccount(this.tenant); }, immutable: true },
  });
  schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB deletes the visitor's data by itself

  schema.pre('validate', function stamp() {
    if (this.isNew) this.set(current());
  });
  schema.pre(/^(find|count|distinct|update|delete|replace)/, { query: true, document: false }, function scope() {
    const { tenant, expiresAt } = current();
    this.where({ tenant });
    if (this.getOptions().upsert && expiresAt) {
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

/** A unique index: across the whole database normally, per person when several share it. */
export const uniqueIndex = (schema, fields, options = {}) =>
  schema.index(shared ? { tenant: 1, ...fields } : fields, { ...options, unique: true });
