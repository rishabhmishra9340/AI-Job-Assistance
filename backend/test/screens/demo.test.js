import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startApp, JOB_TEXT } from '../helpers.js';
import { open } from './browser.js';

let app;
before(async () => { app = await startApp('screens-demo', { DEMO_MODE: 'true', DEMO_STARTS_PER_ADDRESS: '50', DEMO_STARTS_PER_10_MIN: '50' }); });
after(() => app.stop());

async function visitor(size) {
  const v = await open(app.base, size);
  await v.button('Try the demo').click();
  await v.page.getByText('Your next step').waitFor();
  return v;
}

for (const [device, size] of [['laptop', undefined], ['phone', { width: 375, height: 812 }]]) {
  test(`${device}: finish the suggested application from start to end`, async () => {
    const { page, button, clean, close } = await visitor(size);
    try {
      await page.getByRole('link', { name: 'Continue' }).click();
      await page.getByLabel(/notice period/).fill('30 days');
      await button('Save and check').click();
      await page.getByText('1 question still needs your answer').waitFor();
      await button('Answer now').click();
      await page.getByLabel(/Why do you want to work at Paperkite/).fill('I send invoices myself and know the pain.');
      await button('Make a version for this job').click();
      await button('Make it again').waitFor();
      assert.equal(await page.getByLabel(/Why do you want to work at Paperkite/).inputValue(), 'I send invoices myself and know the pain.', 'unsaved words are kept');
      const download = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Download Word file' }).click();
      assert.match((await download).suggestedFilename(), /\.docx$/);
      await button('Save and check').click();
      assert.equal(await button('Approve').isDisabled(), true);
      await page.getByLabel('I read all of it, and it is true.').check();
      await button('Approve').click();
      await page.getByText('Send it yourself').waitFor();
      await button('I sent it').click();
      await button('Yes, I sent it').click();
      await page.getByText(/^Sent on/).waitFor();
      await page.getByText('Interview', { exact: true }).first().click();
      await page.getByText('Good luck!').waitFor();
      clean();
    } finally { await close(); }
  });
}

test('find, search, hide and add jobs', async () => {
  const { page, button, go, clean, close } = await visitor();
  try {
    await go('/find');
    await page.getByText('12 jobs').waitFor();
    await button('Find new jobs').click();
    await page.getByText('4 new jobs found').waitFor();
    await page.getByText('16 jobs', { exact: true }).waitFor();
    await page.getByText('without a score').waitFor({ state: 'detached' });
    await page.getByLabel('Search', { exact: true }).fill('bluebird');
    await page.getByText('1 job', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Full Stack Developer (React / Node.js)' }).click();
    await button('Hide this job').click();
    await page.getByText('This job is hidden').waitFor();
    await go('/find');
    await page.getByText('15 jobs', { exact: true }).waitFor();
    await page.getByLabel('Show').selectOption('hidden');
    await page.getByText('1 job', { exact: true }).waitFor();
    await page.getByText('Bluebird Post').waitFor();
    await button('Clear filters').click();
    await button('Add a job').click();
    await page.getByLabel('Job text').fill(JOB_TEXT);
    await button('Add and score').click();
    await page.getByText('Job added').waitFor();
    await page.getByRole('link', { name: 'Open job' }).click();
    await page.getByRole('heading', { name: 'Full Stack Developer', level: 1 }).waitFor();
    clean();
  } finally { await close(); }
});

test('apply to several jobs from the apply list', async () => {
  const { page, button, go, clean, close } = await visitor();
  try {
    await go('/queue');
    await page.getByLabel('Add up to').selectOption('5');
    await button('Add my best matches').click();
    await page.getByText('5 jobs on the list').waitFor();
    // The words are also in the "Copy" buttons of each job, so ask for the box itself.
    const box = (name) => page.getByRole('textbox', { name });
    await box(/notice period/).fill('30 days');
    await button('Use for all 5').first().click();
    await box(/notice period/).waitFor({ state: 'detached' });
    await box(/Why do you want/).fill('{company} makes something I would use.');
    await button('Use for all 5').click();
    await page.getByText('Ready to check').first().waitFor();
    await button('Make a resume version for each').click();
    await page.getByText('5 resume versions made.').waitFor();
    await page.getByLabel(/I read the 5 applications/).check();
    await button('Approve all 5').click();
    await button('Start sending').click();
    await page.getByText('Sending now').waitFor();
    const titles = [];
    for (const action of ['I sent it', 'Skip this job', 'I sent it', 'I sent it']) {
      const heading = page.locator('#current + p');
      titles.push(await heading.innerText());
      await button(action).click();
      await page.waitForFunction((t) => document.querySelector('#current + p')?.innerText !== t, titles.at(-1));
    }
    await button('Do it later').click();
    await page.getByText('Sending now').waitFor({ state: 'detached' });
    await button('Start sending').click();
    await button('I sent it').click();
    await page.getByText('You are done for now').waitFor();
    assert.equal(new Set(titles).size, 4);
    await go('/applications');
    await page.getByText(/Sent today/).nth(3).waitFor();
    clean();
  } finally { await close(); }
});

test('changing the profile warns before leaving, saves, and offers new scores', async () => {
  const { page, button, go, clean, close } = await visitor();
  try {
    await go('/profile');
    const work = page.getByLabel('What you usually do at work');
    assert.match(await work.inputValue(), /40,000 shoppers/);
    const tag = (name) => button(`Remove ${name}`);
    await tag('Next.js').click();
    await page.getByLabel('Frameworks').fill('Svelte, Vue');
    await tag('Svelte').waitFor(); // a comma ends a tag; what is still being typed counts too
    await page.getByRole('link', { name: 'Jobs', exact: true }).click();
    await button('Stay').click();
    await tag('Vue').waitFor();
    await button('Save profile').click();
    await page.getByText('Saved', { exact: true }).waitFor();
    assert.equal(await tag('Svelte').count() + await tag('Vue').count() + await tag('Next.js').count(), 2);
    assert.match(await work.inputValue(), /40,000 shoppers/, 'numbers with commas survive');
    await page.getByRole('link', { name: 'Jobs', exact: true }).click();
    await page.getByText('Some scores are old').waitFor();
    await button('Update scores').click();
    await page.waitForFunction(() => !/Old score/.test(document.body.innerText));
    await page.getByText('Scoring jobs').waitFor({ state: 'detached' });
    assert.equal(await page.getByText('Some scores are old').count(), 0);
    clean();
  } finally { await close(); }
});

test('settings are kept, and impossible ones are explained', async () => {
  const { page, button, go, problems, close } = await visitor();
  try {
    await go('/settings');
    await page.getByLabel('Least years').fill('9');
    await button('Save preferences').click();
    await page.getByText(/cannot be more than/).waitFor();
    await page.getByLabel('Least years').fill('3');
    await page.getByLabel('Job titles').fill('Platform Engineer');
    await page.getByLabel('Job titles').press('Enter');
    await page.getByLabel('Pay you expect').fill('800000');
    await page.getByLabel('Currency').selectOption('INR');
    await page.getByText('That is 8 lakh rupees a year.').waitFor();
    await page.getByLabel('Notice period').selectOption('15 days');
    await page.getByText('Contract', { exact: true }).click();
    await button('Save preferences').click();
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.reload();
    await button('Remove Platform Engineer').waitFor();
    assert.equal(await page.getByLabel('Notice period').inputValue(), '15 days');
    assert.equal(await page.getByLabel('Contract').isChecked(), true);
    await page.getByRole('link', { name: 'Letter and answers' }).click();
    await button('Add answer').click();
    await page.getByLabel('Question').fill('Why do you want to work at {company}?');
    await page.getByLabel('Your answer').fill('I like {company}.');
    await button('Save letter and answers').click();
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.reload();
    assert.equal(await page.getByLabel('Your answer').inputValue(), 'I like {company}.');
    assert.equal(problems.filter((p) => !/400/.test(p)).length, 0);
  } finally { await close(); }
});

test('leaving, and a demo that ends while you are using it', async () => {
  const { page, button, close } = await visitor();
  const visitors = () => mongoose.connection.db.collection('demovisitors').countDocuments();
  try {
    const before = await visitors(); // visitors of the tests above are still there
    await button('Leave demo').click();
    await button('Leave and delete').click();
    await button('Try the demo').waitFor();
    assert.equal(await visitors(), before - 1);
    await button('Try the demo').click();
    await page.getByText('Your next step').waitFor();
    await mongoose.connection.db.collection('demovisitors').updateMany({}, { $set: { expiresAt: new Date(0) } });
    await page.getByRole('link', { name: 'Jobs', exact: true }).click();
    await page.getByText('Your demo has ended').waitFor();
    await button('Try the demo').click();
    await page.getByText('Your next step').waitFor();
  } finally { await close(); }
});
