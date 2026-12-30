import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startApp, JOB_TEXT } from './helpers.js';

const PASSWORD = 'correct-horse-battery';
const FRIEND = 'same:password-for-both';
let app;
let owner;
before(async () => {
  app = await startApp('owner', { DEMO_MODE: 'true', OWNER_PASSWORD: PASSWORD, FRIEND_ACCOUNTS: `Amit:${FRIEND}, neha:${FRIEND}`, DEMO_MAX_CHANGES: '3' });
  owner = await import('../src/demo/owner.js');
});
after(() => app.stop());
beforeEach(async () => {
  owner.resetSignInLimits();
  for (const c of await mongoose.connection.db.collections()) await c.deleteMany({});
});

async function signedIn(username, password = PASSWORD) {
  const call = app.browser();
  const r = await call('POST', '/session', { username, password });
  assert.equal(r.status, 201);
  return call;
}
async function withResume(call) {
  const { samplePerson } = await import('../src/demo/sample-person.js');
  const { resume } = await samplePerson();
  const form = new FormData();
  form.append('resume', new Blob([resume.file], { type: resume.mimeType }), 'Mine.docx');
  const r = await call('POST', '/profile/resume', form);
  assert.equal(r.status, 201, JSON.stringify(r.error));
  await call('PUT', '/profile', { fullName: 'The Owner', phone: '+1 202-555-0199' });
}

test('only the right password signs in, and guessing is stopped', async () => {
  const call = app.browser();
  assert.equal((await call('GET', '/demo')).data.canSignIn, true);
  for (const password of ['', 'wrong', undefined, { $ne: '' }, `${PASSWORD} `]) assert.equal((await call('POST', '/session', { password })).status, 401);
  assert.equal(call.cookie(), '');
  const blocked = await call('POST', '/session', { password: PASSWORD });
  assert.equal(blocked.status, 429, 'after five wrong ones even the right one has to wait');
  assert.ok(Number(blocked.res.headers.get('retry-after')) > 0);
});

test('the cookie is safe, forged ones fail, and signing out ends it', async () => {
  const call = app.browser();
  const { setCookie } = await call('POST', '/session', { password: PASSWORD }, { 'x-forwarded-proto': 'https' });
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /SameSite=Lax/i);
  const stored = JSON.stringify(await mongoose.connection.db.collection('ownersessions').find().toArray());
  assert.ok(!stored.includes(call.cookie().split('=')[1]), 'the database holds only a hash');
  assert.equal((await call('GET', '/profile')).status, 200);
  assert.equal((await app.browser()('GET', '/profile', undefined, { cookie: `owner_session=${'a'.repeat(43)}` })).status, 401);
  const other = await app.browser()('POST', '/session', { password: PASSWORD }, { origin: 'https://evil.test' });
  assert.equal(other.status, 403);

  const kept = call.cookie();
  await call('DELETE', '/session');
  assert.equal((await app.browser()('GET', '/profile', undefined, { cookie: kept })).status, 401);
});

test('the owner has the full app: empty at first, resume upload, no demo limits, never deleted', async () => {
  const call = await signedIn();
  assert.equal((await call('GET', '/profile')).data, null);
  await withResume(call);
  const added = await call('POST', '/jobs/import-text', { text: JOB_TEXT });
  assert.equal(added.status, 201, JSON.stringify(added.error));
  const { data } = await call('POST', `/jobs/${added.data.job._id}/application`);
  const id = (data.application ?? data)._id;
  assert.equal((await call('POST', `/applications/${id}/generate`, {})).status, 200);
  const made = await call('POST', `/applications/${id}/tailored-file`);
  assert.equal(made.status, 200, JSON.stringify(made.error));
  assert.equal((await call('POST', '/queue', { jobIds: [added.data.job._id] })).status < 300, true);
  for (let i = 0; i < 5; i++) assert.equal((await call('PUT', '/profile', { location: `City ${i}` })).status, 200);
  for (const name of ['profiles', 'jobs', 'applications', 'tailoredresumes', 'queueitems']) {
    const docs = await mongoose.connection.db.collection(name).find().toArray();
    assert.ok(docs.length, name);
    assert.ok(docs.every((d) => d.tenant === 'owner' && !('expiresAt' in d)), `${name} stays`);
  }
  const link = await call('POST', '/jobs/import-url', { url: 'javascript:alert(1)' });
  assert.equal(link.status, 400, 'reaches the real check, not "off in the demo"');
});

test('a demo visitor and the owner never reach each other', async () => {
  const mine = await signedIn();
  await withResume(mine);
  const job = (await mine('POST', '/jobs/import-text', { text: JOB_TEXT })).data.job._id;
  const visitor = app.browser();
  await visitor('POST', '/demo');

  const seen = JSON.stringify([await visitor('GET', '/profile'), await visitor('GET', '/jobs'), await visitor('GET', '/applications')].map((r) => r.data));
  assert.ok(!/The Owner|555-0199|Mine\.docx|Test Harbour/.test(seen));
  assert.equal((await visitor('GET', `/jobs/${job}`)).status, 404);
  assert.equal((await visitor('PATCH', `/jobs/${job}`, { hidden: true })).status, 404);
  assert.equal((await visitor('PUT', '/profile', { tenant: 'owner', fullName: 'Intruder' })).status < 500, true);
  assert.equal((await visitor('POST', '/profile/resume')).status, 403);
  assert.equal((await mine('GET', '/jobs')).data.jobs.length, 1, 'no sample jobs');
  await visitor('DELETE', '/demo');
  assert.equal((await mine('GET', '/profile')).data.fullName, 'The Owner');
  assert.equal((await mine('GET', '/jobs')).data.jobs.length, 1);
});

test('friends have accounts of their own, and nobody sees anybody else', async () => {
  for (const body of [{ username: 'amit', password: PASSWORD }, { username: 'owner', password: FRIEND }, { username: 'nobody', password: FRIEND }, { username: { $ne: '' }, password: FRIEND }]) {
    assert.equal((await app.browser()('POST', '/session', body)).status, 401);
  }
  owner.resetSignInLimits();
  // Amit and Neha even have the same password.
  const people = [await signedIn(), await signedIn('amit', FRIEND), await signedIn(' Neha ', FRIEND)];
  const [mine, amit, neha] = people;
  assert.deepEqual(await Promise.all(people.map(async (p) => (await p('GET', '/demo')).data.account)), ['owner', 'amit', 'neha']);
  await withResume(mine);
  assert.equal((await amit('GET', '/profile')).data, null, 'starts empty');
  await withResume(amit);
  await amit('PUT', '/profile', { fullName: 'Amit' });
  const job = (await amit('POST', '/jobs/import-text', { text: JOB_TEXT })).data.job._id;
  const contact = (await amit('POST', `/outreach/jobs/${job}/contacts`, { name: 'Private Person' })).data._id;

  for (const other of [mine, neha]) {
    assert.equal((await other('GET', '/jobs')).data.jobs.length, 0);
    assert.equal((await other('GET', `/jobs/${job}`)).status, 404);
    assert.equal((await other('DELETE', `/outreach/contacts/${contact}`)).status, 404);
  }
  assert.equal((await neha('GET', '/profile')).data, null);
  assert.equal((await mine('GET', '/profile')).data.fullName, 'The Owner');
  for (let i = 0; i < 5; i++) assert.equal((await amit('PUT', '/profile', { location: `City ${i}` })).status, 200, 'no demo limits');
  for (const name of ['profiles', 'jobs', 'contacts']) {
    const docs = await mongoose.connection.db.collection(name).find({ tenant: 'friend:amit' }).toArray();
    assert.ok(docs.length && docs.every((d) => !('expiresAt' in d)), `${name} stays`);
  }
  await amit('DELETE', '/session');
  assert.equal((await amit('GET', '/profile')).status, 401);
  assert.equal((await neha('GET', '/profile')).status, 200, 'signing out touches only your own session');
});

test('a mistake in FRIEND_ACCOUNTS stops the start, without showing a password', async () => {
  const { spawnSync } = await import('node:child_process');
  const start = (value) => spawnSync(process.execPath, ['-e', "import('./src/config/env.js')"], { cwd: new URL('..', import.meta.url), env: { ...process.env, DEMO_MODE: 'true', FRIEND_ACCOUNTS: value }, encoding: 'utf8' });
  assert.equal(start('').status, 0);
  for (const value of ['amit:short-pw', 'just-a-secret-text', 'owner:secret-long-password', 'amit:secret-long-password,amit:secret-long-password']) {
    const { status, stderr } = start(value);
    assert.notEqual(status, 0, value);
    assert.match(stderr, /Error: FRIEND_ACCOUNTS:/);
    assert.doesNotMatch(stderr, /short-pw|secret-text|secret-long/);
  }
});
