import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startApp, until, JOB_TEXT } from './helpers.js';

// The normal version on your own computer: no demo rules, and the database stays as it always was.
let app;
let call;
before(async () => { app = await startApp('local'); call = app.browser(); });
after(() => app.stop());

test('there is no demo, and no way to start one', async () => {
  assert.deepEqual((await call('GET', '/demo')).data, { enabled: false });
  assert.equal((await call('POST', '/demo')).status, 404);
  assert.equal((await call('GET', '/profile')).status, 200);
});

test('the database keeps its original indexes and gets no demo fields', async () => {
  const names = async (c) => (await mongoose.connection.db.collection(c).indexes()).filter((i) => i.unique).map((i) => i.name).sort();
  assert.deepEqual(await names('jobs'), ['normalizedUrl_1', 'source_1_sourceJobId_1']);
  assert.deepEqual(await names('applications'), ['job_1', 'normalizedUrl_1']);
  assert.equal(mongoose.model('Job').schema.path('tenant'), undefined);
  assert.equal(mongoose.model('Profile').schema.path('expiresAt'), undefined);
});

test('uploading a Word resume fills in the profile', async () => {
  const { samplePerson } = await import('../src/demo/sample-person.js');
  const { resume } = await samplePerson();
  const form = new FormData();
  form.append('resume', new Blob([resume.file], { type: resume.mimeType }), resume.fileName);
  const { status, data } = await call('POST', '/profile/resume', form);
  assert.equal(status, 201);
  assert.equal(data.fullName, 'Riya Demo');
  // Dots inside "Node.js" and "2.4" are not the end of a sentence.
  assert.ok(data.keyResponsibilities.includes('Designed REST API services in Node.js and Express backed by PostgreSQL'));
  assert.ok(data.keyResponsibilities.some((r) => r.includes('from 2.4 to 0.9 seconds')));
  assert.equal(data.resume.text, undefined); // the resume itself is never sent back
  const bad = new FormData();
  bad.append('resume', new Blob(['not a pdf']), 'resume.pdf');
  assert.ok((await call('POST', '/profile/resume', bad)).status >= 400);
});

test('paste a job, score it, prepare it, approve it, mark it applied', async () => {
  const added = await call('POST', '/jobs/import-text', { text: JOB_TEXT, url: 'https://example.com/jobs/1?utm_source=x' });
  assert.equal(added.status, 201);
  assert.equal((await call('POST', '/jobs/import-text', { text: JOB_TEXT, url: 'https://example.com/jobs/1' })).data.duplicate, true);
  const { application } = (await call('POST', `/jobs/${added.data.job._id}/application`)).data;
  const drafted = (await call('POST', `/applications/${application._id}/generate`, {})).data;
  assert.match(drafted.package.coverLetter, /Test Harbour/);
  assert.equal((await call('POST', `/applications/${application._id}/approve`, { confirm: true })).status, 400); // unanswered questions
  const answers = drafted.package.answers.map(({ question, answer }) => ({ question, answer: answer || 'My answer', needsUserInput: false }));
  await call('PUT', `/applications/${application._id}/package`, { answers });
  assert.equal((await call('POST', `/applications/${application._id}/approve`, { confirm: true })).data.status, 'Ready to Apply');
  assert.equal((await call('POST', `/applications/${application._id}/applied`, { confirm: true })).data.status, 'Applied');
  assert.equal((await call('GET', '/dashboard/stats')).data.submitted, 1);
});

test('a job link must be a web link', async () => {
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'nonsense']) {
    assert.equal((await call('POST', '/jobs/import-text', { text: JOB_TEXT, url })).status, 400, url);
  }
});

test('scoring twice at once starts one run', async () => {
  const runs = await Promise.all([call('POST', '/jobs/match', { includeStale: true }), call('POST', '/jobs/match', { includeStale: true })]);
  assert.ok(runs.every((r) => r.status === 202));
  await until(async () => !(await call('GET', '/jobs/match/status')).data.running);
});

test('other websites cannot change anything', async () => {
  assert.equal((await call('POST', '/jobs/match', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', '/jobs/match', {}, { origin: app.base })).status, 202);
});
