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

test('a missing skill is added only after you say you have it, and is remembered', async () => {
  const text = `Backend Developer at Gap Works\nLocation: Pune, India\nRequirements\n- 3-5 years of experience\n- Python, Java and Kubernetes\n- RESTful APIs\nResponsibilities\n- Build services that people enjoy using every day`;
  const { job } = (await call('POST', '/jobs/import-text', { text })).data;
  const { application } = (await call('POST', `/jobs/${job._id}/application`)).data;
  const path = `/applications/${application._id}/tailored-file`;
  const file = async () => Buffer.from(await (await fetch(`${app.base}/api${path}/download`)).arrayBuffer());
  const { extractResumeText } = await import('../src/services/resume.service.js');
  const read = async (buffer) => extractResumeText({ buffer, originalname: 'resume.docx' });

  const before = (await call('GET', path)).data;
  assert.deepEqual([before.exists, [...before.missing].sort()], [false, ['Java', 'Kubernetes']]);
  const made = (await call('POST', path)).data;
  assert.deepEqual([...made.missing].sort(), ['Java', 'Kubernetes']);
  assert.ok(made.matched.includes('REST API'));
  assert.doesNotMatch(await read(await file()), /\bJava\b|Kubernetes/);
  assert.equal((await call('POST', path, { haveSkills: ['Cobol'] })).status, 400);

  const added = (await call('POST', path, { haveSkills: ['Java'] })).data;
  assert.deepEqual(added.missing, ['Kubernetes']);
  assert.deepEqual(added.added, [{ skill: 'Java', line: 'Languages' }]);
  assert.match(await read(await file()), /Languages: [^\n]*\bJava\b/);

  // Your own edited file: the skill goes into it, and it stays your file.
  const form = new FormData();
  form.append('resume', new Blob([await file()]), 'mine.docx');
  assert.deepEqual((await call('POST', `${path}/upload`, form)).data.missing, ['Kubernetes']);
  // An answer saved by an older version corrects itself.
  await mongoose.model('TailoredResume').updateOne({ application: application._id }, { missing: ['REST API', 'Kubernetes'] });
  assert.deepEqual((await call('GET', path)).data.missing, ['Kubernetes']);
  const own = (await call('POST', path, { haveSkills: ['Kubernetes'] })).data;
  assert.deepEqual([own.custom, own.fileName, own.missing], [true, 'mine.docx', []]);
  assert.deepEqual(own.added, [{ skill: 'Kubernetes', line: 'Tools' }]);
  assert.match(await read(await file()), /Tools: [^\n]*Kubernetes/);

  // A new resume keeps what you confirmed, unless you took it off your profile.
  const { resume } = await (await import('../src/demo/sample-person.js')).samplePerson();
  const upload = async () => {
    const f = new FormData();
    f.append('resume', new Blob([resume.file], { type: resume.mimeType }), resume.fileName);
    return (await call('POST', '/profile/resume', f)).data.technicalSkills;
  };
  const skills = await upload();
  assert.ok(skills.includes('Java') && skills.includes('Kubernetes'));
  await call('PUT', '/profile', { technicalSkills: skills.filter((s) => s !== 'Java') });
  assert.ok(!(await upload()).includes('Java'));
});

test('"REST" is the technology only in capitals', async () => {
  const { skillTools } = await import('../src/services/free-ai.service.js');
  assert.ok(skillTools.skillsIn('GraphQL | REST | SQL').includes('rest api'));
  assert.ok(skillTools.skillsIn('Built REST APIs').includes('rest api'));
  assert.ok(!skillTools.skillsIn('and the rest of the team').includes('rest api'));
});

test('"AWS Lambda" in a job is the "Lambda" in a resume, and "LLMs" is one skill', async () => {
  const { gapsForText } = await import('../src/services/resume-docx.service.js');
  const job = { description: 'Build services on AWS Lambda and work with LLMs.', requiredSkills: ['AWS Lambda', 'LLMs'] };
  const gaps = (text) => gapsForText(text, { job, analysis: { requiredSkills: ['AWS Lambda', 'LLMs'] } });
  assert.deepEqual(gaps('AWS & Cloud: Lambda | S3').missing, ['LLMs']);
  assert.deepEqual(gaps('Cloud: S3').missing, ['AWS Lambda', 'LLMs']);
  assert.deepEqual(gaps('Cloud: AWS Lambda | LLM').missing, []);
});
