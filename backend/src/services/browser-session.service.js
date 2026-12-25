import { env } from '../config/env.js';
import { httpError } from '../utils/errors.js';

/*
 * The one assistant browser window, shared by every feature that drives a page (today: form assist).
 * - Opens on first use and is reused after that: each task gets a tab in the same window.
 * - Visible, and openly automated: Chrome shows its "controlled by automated test software" bar. No
 *   attempt is made to hide that; the sites it visits are ones where filling a form is permitted.
 * - Uses its own Chrome profile folder (env.browserProfileDir, kept out of Git), so anything you sign in
 *   to or accept in this window is remembered between runs. Your everyday Chrome profile is never used.
 * - LinkedIn, Naukri and Indeed are never opened here: you open those in your own browser.
 */

let playwright = null;
export async function playwrightAvailable() {
  if (playwright) return true;
  try {
    playwright = await import('playwright');
    return true;
  } catch {
    return false;
  }
}

let context = null; // the open window (a Playwright persistent context)
let opening = null; // promise while it starts, so two requests at once still open one window
const claimed = new WeakSet(); // tabs handed out already

/** Prefers the installed Google Chrome (no download needed), then Playwright's own Chromium. */
async function launch() {
  const errors = [];
  for (const options of [{ channel: 'chrome' }, {}]) {
    try {
      return await playwright.chromium.launchPersistentContext(env.browserProfileDir, {
        headless: env.browserHeadless,
        viewport: null, // use the real window size
        ...options,
      });
    } catch (err) {
      errors.push(err.message.split('\n')[0]);
    }
  }
  throw httpError(501, `Could not open a browser. Install Google Chrome, or run "npx playwright install chromium" in backend/. (${errors.join(' | ')})`, 'BROWSER_UNAVAILABLE');
}

async function getContext() {
  if (context) return context;
  if (!(await playwrightAvailable())) {
    throw httpError(501, 'The assistant browser needs Playwright: in backend/ run "npm install playwright".', 'BROWSER_UNAVAILABLE');
  }
  opening ??= launch()
    .then((ctx) => {
      context = ctx;
      // Closing the window by hand ends the session; the next task simply opens a new one.
      ctx.on('close', () => {
        if (context === ctx) context = null;
      });
      return ctx;
    })
    .finally(() => {
      opening = null;
    });
  return opening;
}

/** A tab for one task. Reuses the empty tab a fresh window starts with, otherwise opens a new one. */
export async function newPage() {
  const ctx = await getContext();
  const blank = ctx.pages().find((p) => !claimed.has(p) && p.url() === 'about:blank');
  const page = blank ?? (await ctx.newPage());
  claimed.add(page);
  await page.bringToFront().catch(() => {});
  return page;
}

export const isOpen = () => Boolean(context);

/** Closes the window. Logins stay saved in the profile folder. */
export async function closeBrowser() {
  const ctx = context ?? (await opening?.catch(() => null));
  context = null;
  await ctx?.close().catch(() => {});
}
