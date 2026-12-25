import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { startApp, JOB_TEXT } from './helpers.js';

// This computer, using the public site's database: always the owner, without signing in.
let app;
let local;
let dir;
const localName = `test-online-from-${process.pid}`;
const at = (name) => { const u = new URL(process.env.TEST_MONGODB_URI); u.pathname = `/${name}`; return u.href; };
before(async () => {
  app = await startApp('online', { ONLINE_DATA: 'true' });
  local = await mongoose.createConnection(at(localName)).asPromise();
  dir = mkdtempSync(path.join(tmpdir(), 'job-assistant-env-'));
});
after(async () => { await local.dropDatabase(); await local.close(); await app.stop(); rmSync(dir, { recursive: true }); });

function goOnline(address) {
  return new Promise((resolve) => {
    const file = path.join(dir, '.env');
    writeFileSync(file, 'PORT=5000\nMONGODB_URI=mongodb://127.0.0.1:27017/ai-job-assistant\nAI_MODE=free\n');
    const child = spawn(process.execPath, [fileURLToPath(new URL('../scripts/go-online.mjs', import.meta.url))], { env: { ...process.env, LOCAL_MONGODB_URI: at(localName), ENV_FILE: file } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.stdin.end(`${address}\n`);
    child.on('exit', (code) => resolve({ code, out, env: readFileSync(file, 'utf8') }));
  });
}

test('moving your data online keeps it whole, leaves the original alone, and this computer then uses it', async () => {
  const oid = () => new mongoose.Types.ObjectId();
  const [profile, job, application] = [oid(), oid(), oid()];
  await local.db.collection('profiles').insertOne({ _id: profile, fullName: 'The Owner', preferences: {}, resume: { fileName: 'Mine.docx', file: Buffer.from('file bytes') }, updatedAt: new Date() });
  await local.db.collection('jobs').insertOne({ _id: job, title: 'Developer', company: 'Harbour', normalizedUrl: 'https://example.com/1', url: 'https://example.com/1', source: 'manual', status: 'new', discoveredAt: new Date() });
  await local.db.collection('applications').insertOne({ _id: application, job, jobTitle: 'Developer', company: 'Harbour', status: 'Applied', normalizedUrl: 'https://example.com/1' });
  // A demo visitor is on the site at the same time.
  await mongoose.connection.db.collection('jobs').insertOne({ title: 'Visitor job', normalizedUrl: 'https://example.com/1', source: 'sample', tenant: 'visitor', expiresAt: new Date(Date.now() + 36e5) });

  const online = at(mongoose.connection.name);
  assert.match((await goOnline('hello')).out, /not a complete address/);
  assert.match((await goOnline('mongodb+srv://me:<pw>@x.mongodb.net/db')).out, /Remove the < and >/);
  const r = await goOnline(online);
  assert.equal(r.code, 0, r.out);
  assert.ok(!r.out.includes(online), 'the address is never shown');
  assert.match(r.env, /^PORT=5000$/m);
  assert.equal(r.env.match(/^MONGODB_URI=/gm).length, 1);
  assert.match(r.env, /^ONLINE_DATA=true$/m);
  assert.match((await goOnline(online)).out, /already online/);
  assert.equal('tenant' in (await local.db.collection('profiles').findOne()), false);

  const call = app.browser();
  assert.equal((await call('GET', '/demo')).data.enabled, false);
  assert.equal((await call('GET', '/profile')).data.fullName, 'The Owner');
  assert.deepEqual((await call('GET', '/jobs')).data.jobs.map((j) => j.title), ['Developer']);
  assert.equal((await call('GET', `/applications/${application}`)).status, 200);
  const file = await mongoose.connection.db.collection('profiles').findOne({ tenant: 'owner' });
  assert.equal(file.resume.file.buffer.toString(), 'file bytes');

  assert.equal((await call('POST', '/jobs/import-text', { text: JOB_TEXT })).status, 201);
  assert.equal(await mongoose.connection.db.collection('jobs').countDocuments({ tenant: 'owner' }), 2);
});
