import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, JOB_TEXT } from '../helpers.js';
import { open } from './browser.js';

let app;
before(async () => { app = await startApp('screens-local'); });
after(() => app.stop());

test('your own copy: from an empty app to a prepared application', async () => {
  const { samplePerson } = await import('../../src/demo/sample-person.js');
  const { resume } = await samplePerson();
  const { page, button, go, clean, close } = await open(app.base);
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
    assert.match(await page.getByLabel('Job titles').inputValue(), /Full Stack Developer/);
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
    await button('Make a version for this job').click();
    await button('Add Java').click();
    await page.getByText('Do you know Java?').waitFor();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-ask.png` });
    await button('Yes, add Java').click();
    await button('Add Java').waitFor({ state: 'detached' });
    await page.getByText('Nothing is missing').waitFor();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-done.png`, fullPage: true });
    clean();
  } finally { await close(); }
});
