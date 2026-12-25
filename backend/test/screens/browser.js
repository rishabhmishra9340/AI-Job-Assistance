import assert from 'node:assert/strict';
import { chromium } from 'playwright';

/** Opens the built app in Chrome. Any error on the page or failed request fails the test (see `clean`). */
export async function open(base, size = { width: 1280, height: 850 }) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await (await browser.newContext({ viewport: size, acceptDownloads: true })).newPage();
  page.setDefaultTimeout(8000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto(base);
  return {
    page,
    button: (name, scope = page) => scope.getByRole('button', { name, exact: typeof name === 'string' }),
    go: (path) => page.evaluate((p) => { window.location.hash = p; }, path),
    clean: () => assert.deepEqual(problems, []),
    problems,
    close: () => browser.close(),
  };
}
