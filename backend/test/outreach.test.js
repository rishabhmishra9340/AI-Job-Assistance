import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startApp, JOB_TEXT } from './helpers.js';

const DAY = '2026-12-30'; // a Wednesday
let app;
let call;
const outreach = async (day = DAY) => (await call('GET', `/outreach?day=${day}`)).data;
const addJob = async (company, extra = '') => (await call('POST', '/jobs/import-text', { text: `${JOB_TEXT.replace('Test Harbour', company)}${extra}` })).data.job._id;

before(async () => {
  app = await startApp('outreach');
  call = app.browser();
  assert.equal((await call('GET', `/outreach?day=${DAY}`)).status, 400, 'needs a resume first');
  const { samplePerson } = await import('../src/demo/sample-person.js');
  const { resume } = await samplePerson();
  const form = new FormData();
  form.append('resume', new Blob([resume.file], { type: resume.mimeType }), resume.fileName);
  await call('POST', '/profile/resume', form);
});
after(() => app.stop());

test('four jobs a day, the same all day, from different companies', async () => {
  for (const c of ['Alder', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir']) await addJob(c);
  await call('POST', '/jobs/import-text', { text: `${JOB_TEXT.replace('Test Harbour', 'Alder').replace('Full Stack', 'Senior Full Stack')}` });
  const [one, two] = await Promise.all([outreach(), outreach()]);
  assert.equal(one.jobs.length, 4);
  for (const again of [two, await outreach()]) assert.deepEqual(again.jobs.map((j) => j._id), one.jobs.map((j) => j._id), 'in the same order');
  assert.equal(new Set(one.jobs.map((j) => j.company)).size, 4);
  assert.equal(one.jobs[0].description, undefined);

  const skipped = one.jobs[0]._id;
  await call('DELETE', `/outreach/jobs/${skipped}`);
  const after = await outreach();
  assert.equal(after.jobs.length, 4, 'another one takes its place');
  assert.ok(!after.jobs.some((j) => j._id === skipped));
  assert.ok(!(await outreach('2026-12-31')).jobs.some((j) => j._id === skipped), 'and it does not come back');
  await call('POST', `/outreach/jobs/${skipped}`, { day: DAY });
  assert.ok((await outreach()).jobs.some((j) => j._id === skipped), 'unless you choose it yourself');
});

test('from adding a person to the last follow-up', async () => {
  const job = (await outreach()).jobs[0];
  const add = (body) => call('POST', `/outreach/jobs/${job._id}/contacts`, body);
  assert.equal((await add({ role: 'HR' })).status, 400);
  assert.equal((await add({ name: 'X', link: 'javascript:alert(1)' })).status, 400);
  const { data: { _id: id } } = await add({ name: 'Meera Nair', kind: 'employee', email: 'Meera@Corp.test' });
  assert.equal((await add({ email: 'meera@corp.test' })).status, 409);
  const find = async (day) => { const d = await outreach(day); return [...d.due, ...d.waiting, ...d.finished, ...d.unsent, ...d.jobs.flatMap((j) => j.people)].find((c) => c._id === id); };

  const { next } = await find();
  assert.equal(next.channel, 'email');
  assert.match(next.message, /^Hi Meera,/);
  assert.match(next.message, /4 years of experience, most recently as Full Stack Developer at Sample Commerce/);
  assert.match(next.message, /refer me/);
  assert.doesNotMatch(next.message, /\{\w+\}|undefined|null/);
  await call('PATCH', `/outreach/contacts/${id}`, { draft: { subject: 'Hello', message: 'My own words' } });
  assert.equal((await find()).next.message, 'My own words');
  assert.equal((await outreach('2026-12-31')).unsent[0]._id, id, 'an unsent one is not lost the next day');

  const send = (day, step) => call('POST', `/outreach/contacts/${id}/sent`, { day, step, subject: 'Hello', message: 'My own words' });
  const clicks = await Promise.all([send(DAY, 0), send(DAY, 0)]);
  assert.deepEqual(clicks.map((r) => r.status).sort(), [200, 409], 'a double click counts once');
  assert.equal((await find()).nextOn, '2027-01-04', 'three days later is a Saturday, so Monday');
  assert.equal((await outreach('2027-01-03')).due.length, 0);
  assert.equal((await call('GET', '/dashboard/stats?day=2027-01-04')).data.followUpsDue, 1);
  const due = (await outreach('2027-01-05')).due[0];
  assert.equal(due.next.subject, 'Re: Hello');
  assert.match(due.next.message, /30 December/);

  await send('2027-01-05', 1); // a day late: the next one still leaves four days
  assert.equal((await find()).nextOn, '2027-01-11');
  await call('POST', `/outreach/contacts/${id}/undo`);
  assert.equal((await find()).nextOn, '2027-01-04');
  await send('2027-01-05', 1);
  assert.match((await find('2027-01-11')).next.message, /last note/);
  await call('PATCH', `/outreach/contacts/${id}`, { status: 'replied' });
  assert.equal((await outreach('2027-02-01')).due.length, 0, 'a reply ends the reminders');
  assert.equal((await outreach()).finished[0].status, 'replied');
  await call('PATCH', `/outreach/contacts/${id}`, { status: 'open' });
  await send('2027-01-11', 2);
  assert.equal((await find()).nextOn, null);
});

test('no more than four people, and a short note when there is no email', async () => {
  const job = (await outreach()).jobs[1];
  for (const kind of ['recruiter', 'manager', 'employee', 'recruiter']) assert.equal((await call('POST', `/outreach/jobs/${job._id}/contacts`, { name: `P ${kind}`, kind })).status, 201);
  assert.equal((await call('POST', `/outreach/jobs/${job._id}/contacts`, { name: 'Fifth' })).status, 409);
  const { people } = (await outreach()).jobs.find((j) => j._id === job._id);
  for (const p of people) {
    assert.equal(p.next.channel, 'linkedin');
    assert.ok(p.next.message.length <= 200, p.next.message);
  }
  assert.equal((await call('DELETE', `/outreach/jobs/${job._id}`)).status, 409);
});

test('only addresses meant for applicants are taken from a posting', async () => {
  const { emailsIn } = await import('../src/services/outreach-text.service.js');
  assert.deepEqual(emailsIn('Write to Jobs@Media-House.test. or privacy@a.test, no-reply@a.test, accommodations@a.test, jobs@media-house.test'), ['jobs@media-house.test']);
  assert.deepEqual(emailsIn('If you need reasonable accommodation in completing this application, please direct your inquiries to jobs@six.test. We are hiring.'), []);
  assert.deepEqual(emailsIn('Email your portfolio to tech@flu.test, along with a short note on a security/privacy concern.'), ['tech@flu.test']);
  const id = await addJob('Hazel', '\nSend your resume to hiring@hazel.test');
  await call('POST', `/outreach/jobs/${id}`, { day: DAY });
  assert.deepEqual((await outreach()).jobs.find((j) => j._id === id).found, ['hiring@hazel.test']);
});

test('settings and days are checked', async () => {
  assert.equal((await call('GET', '/outreach')).status, 400);
  assert.equal((await call('GET', '/outreach?day=2026-02-31')).status, 400);
  assert.equal((await call('PUT', '/outreach/settings', { followUpDays: [0], skipWeekends: true })).status, 400);
  assert.deepEqual((await call('PUT', '/outreach/settings', { followUpDays: [], skipWeekends: false })).data, { followUpDays: [], skipWeekends: false });
  assert.deepEqual((await outreach()).settings, { followUpDays: [], skipWeekends: false }, '"never" is remembered');
  assert.equal(mongoose.model('Contact').schema.path('tenant'), undefined);
});
