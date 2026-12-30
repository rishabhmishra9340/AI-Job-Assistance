import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startApp, JOB_TEXT } from '../helpers.js';
import { open } from './browser.js';

let app;
before(async () => { app = await startApp('screens-local'); });
after(() => app.stop());

test('your own copy: from an empty app to a prepared application', async () => {
  const { samplePerson } = await import('../../src/demo/sample-person.js');
  const { resume } = await samplePerson();
  const { page, button, go, clean, close } = await open(app.base);
  const paper = await page.context().newPage(); // to print a PDF resume
  await paper.setContent('<h1>Riya Demo</h1><p>Full Stack Developer, 4 years of experience</p><h2>Skills</h2><p>React, Node.js, PostgreSQL</p>');
  try {
    await page.getByRole('heading', { name: 'Add your resume' }).waitFor();
    assert.equal(await button('Try the demo').count(), 0);
    const file = page.locator('input[type=file]');
    await file.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') });
    await page.getByText('Please choose a PDF or a Word file').waitFor();
    await file.setInputFiles({ name: resume.fileName, mimeType: resume.mimeType, buffer: resume.file });
    await button('Read my resume').click();
    await page.getByRole('heading', { name: 'My profile' }).waitFor();
    assert.equal(await page.getByLabel('Full name').inputValue(), 'Riya Demo');
    assert.equal(await page.getByText('Leave demo').count(), 0);

    await go('/');
    await page.getByText('Find your first jobs').waitFor();
    await go('/settings');
    await button('Fill from my resume').click();
    await page.getByText('You have unsaved changes').waitFor();
    await button('Remove Full Stack Developer').waitFor();
    await page.getByLabel(/Remotive/).uncheck();
    await button('Save preferences').click();
    await page.getByText('Saved', { exact: true }).waitFor();

    await go('/find');
    await button('Add a job').click();
    await page.getByLabel('Job text').fill(JOB_TEXT.replace('- PostgreSQL', '- PostgreSQL and Java'));
    await page.getByLabel(/Link to the job/).fill('https://example.com/jobs/7');
    await button('Add and score').click();
    await page.getByRole('link', { name: 'Open job' }).click();
    assert.equal(await page.getByRole('link', { name: 'Original posting' }).getAttribute('href'), 'https://example.com/jobs/7');
    await button('Prepare application').click();
    await button('Write a first draft').click();
    await page.getByLabel('Your letter').waitFor();
    assert.match(await page.getByLabel('Your letter').inputValue(), /Test Harbour/);
    // What is missing shows before any file is made. Nothing is added until a skill is ticked.
    const card = page.locator('section', { has: page.getByRole('heading', { name: 'Resume for this job' }) });
    const shot = (name) => process.env.SHOTS && card.screenshot({ path: `${process.env.SHOTS}/tailor-${name}.png` });
    const addJava = async () => {
      assert.equal(await button('Add to my resume').isDisabled(), true);
      await card.getByText('Java', { exact: true }).click();
      await shot('pick');
      await button('Add Java to my resume').click();
      await card.getByText('Java is now in this resume').waitFor();
      await card.getByText('at the end of the Languages line').waitFor();
      assert.equal(await card.getByText('Missing: tick').count(), 0);
    };
    await addJava();
    await page.getByText('press "Write it again" to use it there too').waitFor();
    await shot('added');
    await page.setViewportSize({ width: 375, height: 812 });
    await shot('added-phone');
    await page.setViewportSize({ width: 1280, height: 850 });

    // A PDF cannot be changed: the card says so and offers the Word resume instead.
    const pdf = await paper.pdf();
    await card.locator('input[type=file]').setInputFiles({ name: 'mine.pdf', mimeType: 'application/pdf', buffer: pdf });
    await card.getByText('To add a missing skill, use a Word file').waitFor();
    await shot('pdf-with-word-profile');
    await button('Use my Word resume').click();
    await button('Replace it').click();
    await card.getByText('Java is now in this resume').waitFor();

    // Only a PDF anywhere: upload a Word file right there, then tick.
    await mongoose.model('Profile').updateOne({}, { 'resume.fileName': 'mine.pdf', 'resume.mimeType': 'application/pdf' });
    await card.locator('input[type=file]').setInputFiles({ name: 'mine.pdf', mimeType: 'application/pdf', buffer: pdf });
    await card.getByText('Upload Word file').waitFor();
    await shot('pdf-only');
    await card.locator('input[accept=".docx"]').setInputFiles({ name: resume.fileName, mimeType: resume.mimeType, buffer: resume.file });
    await addJava();
    clean();
  } finally { await close(); }
});
