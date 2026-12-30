import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../helpers.js';
import { open } from './browser.js';

const PASSWORD = 'correct-horse-battery';
let app;
before(async () => { app = await startApp('screens-owner', { DEMO_MODE: 'true', OWNER_PASSWORD: PASSWORD }); });
after(() => app.stop());

for (const [device, size] of [['laptop', undefined], ['phone', { width: 375, height: 812 }]]) {
  test(`${device}: sign in, use your own data, sign out`, async () => {
    const { samplePerson } = await import('../../src/demo/sample-person.js');
    const { resume } = await samplePerson();
    const { page, button, go, problems, close } = await open(app.base, size);
    try {
      await button('Sign in').click();
      await page.getByLabel('Username').fill('owner');
      await page.getByLabel('Password', { exact: true }).fill('wrong password');
      await button('Sign in').click();
      await page.getByText('That name or password is not right.').waitFor();
      await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
      const typed = page.getByLabel('Password', { exact: true });
      await button('Show password').click();
      assert.deepEqual([await typed.getAttribute('type'), await typed.inputValue()], ['text', PASSWORD]);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${device}-eye.png` });
      await button('Hide password').click();
      assert.equal(await typed.getAttribute('type'), 'password');
      await page.getByLabel('Password', { exact: true }).press('Enter');
      if (device === 'laptop') {
        // A new account has no resume yet: this screen, too, says who you are and lets you leave.
        await page.getByText('Signed in as owner').waitFor();
        assert.equal(await page.getByText('is not sent anywhere').count(), 0, 'not true on the site');
        await button('Sign out').click();
        await button('Try the demo').waitFor();
        await button('Sign in').click();
        await page.getByLabel('Username').fill('owner');
        await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
        await button('Sign in').click();
        await page.getByText('Signed in as owner').waitFor();
        if (process.env.SHOTS) {
          await page.screenshot({ path: `${process.env.SHOTS}/new-account.png` });
          await page.setViewportSize({ width: 375, height: 812 });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
          await page.screenshot({ path: `${process.env.SHOTS}/new-account-phone.png` });
          await page.setViewportSize({ width: 1280, height: 850 });
        }
        await page.locator('input[type=file]').setInputFiles({ name: 'Mine.docx', mimeType: resume.mimeType, buffer: resume.file });
        await button('Read my resume').click();
        await page.getByRole('heading', { name: 'My profile' }).waitFor();
      }
      await go('/');
      await page.getByText('Find your first jobs').waitFor(); // the second device finds the same data
      assert.equal(await page.getByText('Leave demo').count(), 0);
      await page.reload();
      await page.getByText('Find your first jobs').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${device}-owner.png` });
      await page.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).click();
      await button('Try the demo').waitFor();
      if (process.env.SHOTS) { await button('Sign in').click(); await page.screenshot({ path: `${process.env.SHOTS}/${device}-signin.png` }); await button('Back to the demo').click(); }
      await button('Try the demo').click();
      await page.getByText('Hello, Riya').waitFor();
      assert.deepEqual(problems.filter((p) => !/401/.test(p)), []);
    } finally { await close(); }
  });
}
