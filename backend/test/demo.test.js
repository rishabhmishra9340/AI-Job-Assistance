import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import JSZip from 'jszip';
import { startApp, until, JOB_TEXT } from './helpers.js';

let app;
let demo;
before(async () => {
  app = await startApp('demo', { DEMO_MODE: 'true', DEMO_MAX_VISITORS: '8', DEMO_MAX_CHANGES: '40', DEMO_STARTS_PER_ADDRESS: '5' });
  demo = await import('../src/demo/demo.routes.js');
});
after(() => app.stop());
beforeEach(async () => {
  demo.resetStartLimits();
  for (const c of await mongoose.connection.db.collections()) await c.deleteMany({});
});

async function visitor() {
  const call = app.browser();
  const started = await call('POST', '/demo');
  assert.equal(started.status, 201, JSON.stringify(started.error));
  return call;
}

test('nothing is reachable before the demo is started', async () => {
  const call = app.browser();
  assert.deepEqual((await call('GET', '/demo')).data, { enabled: true, active: false, expiresAt: null, minutes: 60, owner: false, canSignIn: false });
  assert.equal((await call('POST', '/session', { password: '' })).status, 404, 'no password is set, so nobody can sign in');
  for (const path of ['/profile', '/jobs', '/applications', '/queue', '/dashboard/stats', '/settings/status']) {
    const r = await call('GET', path);
    assert.equal(r.status, 401, path);
    assert.equal(r.error.code, 'DEMO_ENDED');
  }
});

test('a visitor starts with a made-up person, scored jobs and a few applications', async () => {
  const call = app.browser();
  const started = await call('POST', '/demo');
  assert.match(started.setCookie, /HttpOnly/i);
  assert.match(started.setCookie, /SameSite=Lax/i);

  const { data: profile } = await call('GET', '/profile');
  assert.equal(profile.fullName, 'Riya Demo');
  assert.equal(profile.email, 'riya.demo@example.com');
  assert.equal(profile.totalExperienceYears, 4);
  assert.deepEqual(profile.companies.map((c) => c.name), ['Sample Commerce', 'Example Studio']);
  assert.equal(profile.projects.length, 2);
  assert.equal(profile.education.length, 1);

  const { data: { jobs } } = await call('GET', '/jobs');
  assert.equal(jobs.length, 12);
  assert.ok(jobs.every((j) => j.match.status === 'scored'));
  const categories = new Set(jobs.map((j) => j.match.category));
  assert.ok(categories.has('Excellent') && categories.size >= 3, `a useful spread of scores, got ${[...categories]}`);

  const { data: { applications } } = await call('GET', '/applications');
  assert.deepEqual(applications.map((a) => a.status).sort(), ['Applied', 'Interview', 'Rejected', 'Saved']);
});

test('starting twice keeps the same demo', async () => {
  const call = await visitor();
  await call('PUT', '/profile', { location: 'Delhi, India' });
  assert.equal((await call('POST', '/demo')).status, 200);
  assert.equal((await call('GET', '/profile')).data.location, 'Delhi, India');
});

test('two visitors never see or change each other’s data', async () => {
  const [a, b] = await Promise.all([visitor(), visitor()]);
  await a('PUT', '/profile', { fullName: 'Changed By A' });
  const { data: { jobs } } = await a('GET', '/jobs');
  const { data: { applications } } = await a('GET', '/applications?status=Saved');
  const jobId = jobs[0]._id;
  const appId = applications[0]._id;
  await a('POST', `/applications/${appId}/tailored-file`);
  await a('POST', '/queue', { jobIds: [jobId] });
  const itemId = (await a('GET', '/queue')).data.items[0]._id;
  const { data: person } = await a('POST', `/outreach/jobs/${jobId}/contacts`, { name: 'Private Person' });
  const snapshot = async () => JSON.stringify([await a('GET', '/jobs'), await a('GET', `/applications/${appId}`), await a('GET', '/queue'), await a('GET', '/outreach?day=2026-12-30')].map((r) => r.data));
  await a('GET', '/outreach?day=2026-12-30'); // chooses the jobs of the day, so do it before comparing
  const before = await snapshot();

  assert.equal((await b('GET', '/profile')).data.fullName, 'Riya Demo');
  assert.equal((await b('GET', '/queue')).data.items.length, 0);
  const bJobs = new Set((await b('GET', '/jobs')).data.jobs.map((j) => j._id));
  assert.ok(jobs.every((j) => !bJobs.has(j._id)));

  const text = 'x'.repeat(5);
  const attempts = [
    ['GET', `/jobs/${jobId}`], ['POST', `/jobs/${jobId}/match`], ['PATCH', `/jobs/${jobId}`, { hidden: true }], ['POST', `/jobs/${jobId}/application`],
    ['GET', `/applications/${appId}`], ['PATCH', `/applications/${appId}`, { notes: text }], ['DELETE', `/applications/${appId}`],
    ['POST', `/applications/${appId}/generate`, {}], ['POST', `/applications/${appId}/answers`, { questions: [text] }],
    ['POST', `/applications/${appId}/tailor-resume`], ['GET', `/applications/${appId}/tailored-file`], ['POST', `/applications/${appId}/tailored-file`],
    ['GET', `/applications/${appId}/tailored-file/download`], ['DELETE', `/applications/${appId}/tailored-file`],
    ['PUT', `/applications/${appId}/package`, { coverLetter: text }], ['GET', `/applications/${appId}/review`],
    ['POST', `/applications/${appId}/approve`, { confirm: true }], ['POST', `/applications/${appId}/applied`, { confirm: true }],
    ['GET', `/queue/${itemId}`], ['POST', `/queue/${itemId}/done`, { confirm: true }], ['POST', `/queue/${itemId}/skip`],
    ['POST', `/queue/${itemId}/requeue`], ['DELETE', `/queue/${itemId}`],
    ['POST', `/outreach/jobs/${jobId}`, { day: '2026-12-30' }], ['DELETE', `/outreach/jobs/${jobId}`], ['POST', `/outreach/jobs/${jobId}/contacts`, { name: text }],
    ['PATCH', `/outreach/contacts/${person._id}`, { name: text }], ['POST', `/outreach/contacts/${person._id}/sent`, { day: '2026-12-30', step: 0, message: text }],
    ['POST', `/outreach/contacts/${person._id}/undo`], ['DELETE', `/outreach/contacts/${person._id}`],
  ];
  for (const [method, path, body] of attempts) assert.equal((await b(method, path, body)).status, 404, `${method} ${path}`);
  // Actions on "everything" only reach the visitor's own things.
  await b('POST', '/queue/approve', { confirm: true });
  await b('DELETE', '/queue/finished');
  await b('DELETE', '/demo');
  assert.equal(await snapshot(), before);
});

test('the database refuses to answer when no visitor is attached', async () => {
  await visitor();
  for (const name of ['Profile', 'Job', 'Application', 'QueueItem', 'TailoredResume', 'SourceRun', 'Contact']) {
    const Model = mongoose.model(name);
    const uses = [
      () => Model.find(), () => Model.findOne(), () => Model.countDocuments(), () => Model.distinct('_id'), () => Model.exists({}),
      () => Model.updateMany({}, { $set: { x: 1 } }), () => Model.deleteMany({}), () => Model.findOneAndDelete({}), () => Model.aggregate([{ $match: {} }]),
      () => new Model({}).save(), async () => Model.insertMany([{}]), async () => Model.bulkWrite([]), async () => Model.estimatedDocumentCount(),
    ];
    for (const use of uses) await assert.rejects(async () => use(), /without a demo visitor|not available in the demo/, `${name}: ${use}`);
  }
});

test('risky actions are off, and every changing route has been decided on', async () => {
  const call = await visitor();
  const id = 'a'.repeat(24);
  const form = new FormData();
  form.append('resume', new Blob(['x']), 'x.pdf');
  const off = [
    ['POST', '/profile/resume', form], ['POST', '/jobs/import-url', { url: 'http://127.0.0.1/' }], ['POST', `/applications/${id}/assist`, { confirm: true }],
    ['POST', `/applications/${id}/tailored-file/upload`, form], ['DELETE', '/browser'],
  ];
  for (const [method, path, body] of off) {
    const r = await call(method, path, body);
    assert.equal(r.status, 403, path);
    assert.equal(r.error.code, 'DEMO_OFF');
  }
  const { default: routes } = await import('../src/routes/index.js');
  const refused = routes.stack.filter((l) => l.route).flatMap((l) => Object.keys(l.route.methods).map((m) => [m.toUpperCase(), l.route.path.replace(/:\w+/g, id)]))
    .filter(([m, p]) => !demo.isAllowed(m, p)).map(([m, p]) => `${m} ${p}`).sort();
  assert.deepEqual(refused, off.map(([m, p]) => `${m} ${p}`).sort());
});

test('finding new jobs adds the sample ones that fit, once', async () => {
  const call = await visitor();
  const [first] = (await call('POST', '/jobs/discover')).data.summary;
  assert.equal(first.added, 4); // the sales job doesn't fit and is left out
  const [second] = (await call('POST', '/jobs/discover')).data.summary;
  assert.equal(second.added, 0);
  assert.equal((await call('POST', '/jobs/match', {})).status, 202);
  const done = await until(async () => { const { data } = await call('GET', '/jobs/match/status'); return !data.running && data; });
  assert.equal(done.scored, 4);
  assert.equal((await call('GET', '/dashboard/stats')).data.unmatched, 0);
});

test('from a pasted job to "Applied", with a tailored Word resume', async () => {
  const call = await visitor();
  const added = await call('POST', '/jobs/import-text', { text: JOB_TEXT });
  assert.equal(added.status, 201);
  assert.equal(added.data.job.company, 'Test Harbour');
  assert.ok(added.data.job.match.score >= 80);

  await call('POST', '/queue', { jobIds: [added.data.job._id] });
  let queue = (await call('GET', '/queue')).data;
  assert.equal(queue.items[0].readiness, 'needs-answers');
  for (const q of queue.questions) assert.equal((await call('POST', '/queue/answer', { question: q.question, answer: 'I like the work of {company}.' })).status, 200);
  await call('POST', '/queue/tailor');
  queue = (await call('GET', '/queue')).data;
  assert.equal(queue.items[0].readiness, 'needs-approval');
  assert.ok(queue.items[0].answers.some((a) => a.answer === 'I like the work of Test Harbour.'));

  const appId = queue.items[0].application._id;
  const file = await fetchFile(call, appId);
  const words = (xml) => xml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).sort();
  const original = words(await (await JSZip.loadAsync(await sampleFile())).file('word/document.xml').async('text'));
  assert.deepEqual(words(await (await JSZip.loadAsync(file)).file('word/document.xml').async('text')), original, 'same words, only the order differs');

  assert.equal((await call('POST', '/queue/approve', { confirm: true })).data.results[0].approved, true);
  const next = (await call('POST', '/queue/next', { confirm: true })).data.item;
  assert.equal(next.report.manual, true); // never opens a browser
  await call('POST', `/queue/${next._id}/done`, { confirm: true });
  assert.equal((await call('GET', `/applications/${appId}`)).data.application.status, 'Applied');
  assert.equal((await call('POST', `/applications/${appId}/applied`, { confirm: true })).status, 409);
});
async function fetchFile(call, appId) {
  return Buffer.from(await (await fetch(`${app.base}/api/applications/${appId}/tailored-file/download`, { headers: { cookie: call.cookie() } })).arrayBuffer());
}
const sampleFile = async () => (await (await import('../src/demo/sample-person.js')).samplePerson()).resume.file;

test('an ended demo is closed at once, even before its data is deleted', async () => {
  const call = await visitor();
  await mongoose.model('DemoVisitor').updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await call('GET', '/profile')).status, 401);
  assert.equal((await call('GET', '/demo')).data.active, false);
  assert.equal((await call('POST', '/demo')).status, 201); // and can be started again
});

test('all data has an automatic delete date', async () => {
  const call = await visitor();
  const { data: { applications } } = await call('GET', '/applications?status=Saved');
  await call('POST', `/applications/${applications[0]._id}/tailored-file`); // made with an upsert
  await call('POST', '/queue', { jobIds: [(await call('GET', '/jobs')).data.jobs[0]._id] });
  for (const name of ['jobs', 'applications', 'profiles', 'queueitems', 'tailoredresumes', 'contacts', 'demovisitors']) {
    const collection = mongoose.connection.db.collection(name);
    assert.ok(await collection.countDocuments() > 0, name);
    assert.equal(await collection.countDocuments({ expiresAt: { $not: { $type: 'date' } } }), 0, name);
    assert.ok((await collection.indexes()).some((i) => i.expireAfterSeconds === 0), `${name} is cleaned up by MongoDB`);
  }
});

test('leaving deletes the visitor’s data straight away', async () => {
  const call = await visitor();
  assert.equal((await call('DELETE', '/demo')).status, 200);
  for (const c of await mongoose.connection.db.collections()) assert.equal(await c.countDocuments(), 0, c.collectionName);
});

test('limits: starts per address, visitors in total, changes per visitor, jobs and size', async () => {
  for (let i = 0; i < 5; i++) await visitor();
  const sixth = await app.browser()('POST', '/demo');
  assert.equal(sixth.status, 429);
  assert.ok(Number(sixth.res.headers.get('retry-after')) > 0);
  demo.resetStartLimits();
  for (let i = 0; i < 3; i++) await visitor();
  assert.equal((await app.browser()('POST', '/demo')).error.code, 'DEMO_FULL');

  await mongoose.connection.db.collection('demovisitors').deleteMany({});
  demo.resetStartLimits();
  const call = await visitor();
  const { data: { jobs: [job] } } = await call('GET', '/jobs');
  const results = await Promise.all(Array.from({ length: 60 }, (_, i) => call('PATCH', `/jobs/${job._id}`, { hidden: i % 2 === 0 })));
  assert.equal(results.filter((r) => r.status === 200).length, 40, 'exactly the allowance, even all at once');
  assert.equal((await call('GET', '/jobs')).status, 200); // looking around still works

  const other = await visitor();
  assert.equal((await other('PUT', '/profile', { currentTitle: 'x'.repeat(150_000) })).status, 413);
  assert.equal((await other('POST', '/jobs/import-text', { text: 'role '.repeat(5000) })).status, 400);
});
