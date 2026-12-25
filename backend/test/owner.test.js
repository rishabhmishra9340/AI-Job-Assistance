import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startApp, JOB_TEXT } from './helpers.js';

const PASSWORD = 'correct-horse-battery';
let app;
let owner;
before(async () => {
  app = await startApp('owner', { DEMO_MODE: 'true', OWNER_PASSWORD: PASSWORD, DEMO_MAX_CHANGES: '3' });
  owner = await import('../src/demo/owner.js');
});
after(() => app.stop());
beforeEach(async () => {
  owner.resetSignInLimits();
  for (const c of await mongoose.connection.db.collections()) await c.deleteMany({});
});

async function signedIn() {
  const call = app.browser();
  const r = await call('POST', '/session', { password: PASSWORD });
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
