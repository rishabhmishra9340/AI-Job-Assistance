import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../helpers.js';
import { open } from './browser.js';

let app;
before(async () => { app = await startApp('screens-outreach', { DEMO_MODE: 'true' }); });
after(() => app.stop());

for (const [device, size] of [['laptop', undefined], ['phone', { width: 375, height: 812 }]]) {
  test(`${device}: add a person, change the message, send it, get a reply`, async () => {
    const { page, button, go, clean, close } = await open(app.base, size);
    try {
      await button('Try the demo').click();
      await page.getByText('Your next step').waitFor();
      await page.getByRole('link', { name: /^Outreach/ }).filter({ visible: true }).click();
      await page.getByText('Waiting for a reply (1)').waitFor();
      const jobs = page.getByRole('region', { name: "Today's jobs" }).getByRole('article');
      assert.equal(await jobs.count(), 4);
      const job = jobs.first();
      await button('Add a person', job).click();
      await job.getByLabel('Name').fill('Meera Nair');
      await job.getByLabel(/^Email/).fill('meera@corp.test');
      await job.getByText('Hiring manager').click();
      await button('Add person', job).click();
      const message = job.getByRole('textbox', { name: /^Message/ });
      await message.waitFor();
      assert.match(await message.inputValue(), /^Hi Meera,[\s\S]*short call/);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${device}-outreach.png`, fullPage: true });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

      await message.fill('My own words & more');
      const link = new URL(await job.getByRole('link', { name: 'Open in Gmail' }).getAttribute('href'));
      assert.equal(link.host, 'mail.google.com');
      assert.deepEqual([link.searchParams.get('to'), link.searchParams.get('body')], ['meera@corp.test', 'My own words & more']);
      await button('I sent it', job).click(); // straight from the box: the save on leaving it must not come back later
      await job.getByText(/^Follow up \w/).waitFor();
      await button('See message', job).click();
      assert.match(await job.getByRole('textbox', { name: /^Follow-up 1/ }).inputValue(), /I wrote to you on/);
      await button('They replied', job).click();
      await page.getByText('Finished (1)').waitFor();

      await button('Not this job', jobs.nth(1)).click();
      await page.getByRole('combobox', { name: /^Follow up/ }).selectOption('4,10');
      await page.reload();
      await page.getByText('Finished (1)').waitFor();
      assert.equal(await page.getByRole('combobox', { name: /^Follow up/ }).inputValue(), '4,10');
      await go('/');
      await page.getByText('Your next step').waitFor();
      clean();
    } finally { await close(); }
  });
}
