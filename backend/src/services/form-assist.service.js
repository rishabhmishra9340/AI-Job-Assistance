import { env } from '../config/env.js';
import Application from '../models/Application.js';
import Profile from '../models/Profile.js';
import { reviewDetails } from './application.service.js';
import { httpError } from '../utils/errors.js';
import { playwrightAvailable, newPage } from './browser-session.service.js';
import { tailoredUpload } from './tailored-resume.service.js';

export { playwrightAvailable }; // the Settings status still asks this file

/*
 * Form assist (Module 5). Rules this file enforces:
 * - Only the hosted, login-free forms of Greenhouse, Lever and Ashby. Everything else is a manual handoff
 *   (SmartRecruiters, for example, blocks automated browsers: those forms are opened in your own browser).
 * - Only after the user approved the final details (status "Ready to Apply", current version).
 * - Opens a tab in the shared, VISIBLE assistant browser (browser-session.service.js), fills empty text
 *   fields and the resume upload,
 *   and stops. It never clicks anything: the user reviews the form and presses Submit.
 * - Never touches CAPTCHAs or sign-in pages; if the form needs a login, it stops.
 */

const FORMS_OFF = 'Forms are only filled in by the copy on your own computer, because that opens a browser window there.';

const PLATFORMS = [
  { name: 'lever', hosts: ['jobs.lever.co'] },
  { name: 'greenhouse', hosts: ['boards.greenhouse.io', 'job-boards.greenhouse.io'] },
  { name: 'ashby', hosts: ['jobs.ashbyhq.com'] },
];

export function assistSupport(url) {
  if (env.demo) return { supported: false, reason: FORMS_OFF };
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { supported: false, reason: 'No application link for this job. Apply manually.' };
  }
  const platform = PLATFORMS.find((p) => p.hosts.includes(host));
  if (platform) return { supported: true, platform: platform.name };
  if (/(^|\.)smartrecruiters\.com$/.test(host)) {
    return { supported: false, reason: 'SmartRecruiters blocks automated browsers, so this form is not filled for you. Open it in your own browser and copy the text below.' };
  }
  return { supported: false, reason: `Form filling is only offered for Greenhouse, Lever and Ashby hosted forms. Apply manually on ${host}.` };
}

// ---------------------------------------------------------------- filling (exported for tests)

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Fills `value` into the first empty, visible text field matching one of `locators`. */
async function fillFirst(page, locators, value) {
  if (!value) return false;
  for (const make of locators) {
    const loc = make(page).first();
    try {
      if (!(await loc.count()) || !(await loc.isVisible()) || !(await loc.isEditable())) continue;
      const type = (await loc.getAttribute('type')) ?? '';
      if (/^(checkbox|radio|file|submit|button|hidden)$/i.test(type)) continue;
      if ((await loc.inputValue()).trim()) return false; // never overwrite what's there
      await loc.fill(String(value));
      return true;
    } catch {
      /* try the next locator */
    }
  }
  return false;
}

const byLabel = (rx) => (page) => page.getByLabel(rx);
const bySel = (sel) => (page) => page.locator(sel);

export async function fillApplicationForm(page, data) {
  const report = { filled: [], notFilled: [], notes: [] };

  if (await page.locator('input[type="password"]').count()) {
    report.notes.push('This form asks you to sign in. Sign-ins are never automated, so nothing was filled.');
    return report;
  }
  if (await page.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], .g-recaptcha, .h-captcha').count()) {
    report.notes.push('The form has a CAPTCHA. It was left alone; complete it yourself before submitting.');
  }

  const [first, ...rest] = (data.fullName ?? '').trim().split(/\s+/);
  const fields = [
    // Ashby says "Legal First Name"; Greenhouse "First Name".
    ['First name', [bySel('#first_name'), byLabel(/^(legal )?first name/i)], first],
    ['Last name', [bySel('#last_name'), byLabel(/^(legal )?last name/i)], rest.join(' ')],
    ['Full name', [bySel('input[name="name"]'), byLabel(/^(full )?name\b/i)], data.fullName],
    ['Email', [bySel('#email'), bySel('input[name="email"]'), byLabel(/^email/i)], data.email],
    ['Phone', [bySel('#phone'), bySel('input[name="phone"]'), byLabel(/^phone/i)], data.phone],
    ['Location', [bySel('input[name="location"]'), byLabel(/^(current )?(location|city)/i)], data.location],
    ['Current company', [bySel('input[name="org"]'), byLabel(/current (company|employer)/i)], data.currentCompany],
    ['LinkedIn', [bySel('input[name="urls[LinkedIn]"]'), byLabel(/linkedin/i)], data.links?.linkedin],
    ['GitHub', [bySel('input[name="urls[GitHub]"]'), byLabel(/github/i)], data.links?.github],
    ['Portfolio / website', [bySel('input[name="urls[Portfolio]"]'), byLabel(/portfolio|website/i)], data.links?.portfolio],
    ['Cover letter', [bySel('#cover_letter_text'), bySel('textarea[name="cover_letter"]'), byLabel(/cover letter/i), bySel('textarea[name="comments"]')], data.coverLetter],
  ];
  for (const [label, locators, value] of fields) {
    if (!value) continue;
    if (label === 'Full name' && report.filled.includes('First name')) continue; // the form splits the name
    if (await fillFirst(page, locators, value)) report.filled.push(label);
  }
  // Full name and first/last are alternatives: drop whichever the form didn't have.
  if (report.filled.includes('First name')) report.filled = report.filled.filter((f) => f !== 'Full name');

  // Answers: only free-text questions whose label matches the question text closely.
  for (const a of data.answers ?? []) {
    if (!a.answer?.trim()) continue;
    const key = a.question.replace(/[?.!]+$/, '').slice(0, 60);
    if (await fillFirst(page, [byLabel(new RegExp(esc(key), 'i'))], a.answer)) report.filled.push(`Answer: ${a.question}`);
  }

  // Resume: the user's own original file, handed over from memory ({ name, mimeType, buffer }) or a path.
  const resume = data.resumeFile ?? data.resumePath;
  if (resume) {
    const input = page.locator('input[type="file"][name="resume"], input[type="file"]#resume, input[type="file"][id*="resume" i]').first();
    try {
      if (await input.count()) {
        await input.setInputFiles(resume);
        report.filled.push('Resume file');
      } else report.notFilled.push('Resume upload (field not found)');
    } catch (err) {
      report.notFilled.push(`Resume upload (${err.message.split('\n')[0]})`);
    }
  }

  const unanswered = page.locator('select:visible, input[type="radio"]:visible, input[type="checkbox"]:visible');
  if (await unanswered.count()) report.notes.push('Drop-downs, checkboxes and radio buttons (e.g. demographics, consent) are left for you.');
  report.notes.push('Nothing was submitted. Review every field in the browser window, then press Submit yourself.');
  return report;
}

// ---------------------------------------------------------------- session

const sessions = new Map(); // applicationId -> its tab (or 'starting' while it opens)

export async function startAssist(id) {
  if (env.demo) throw httpError(403, FORMS_OFF, 'DEMO_OFF');
  const app = await Application.findById(id);
  if (!app) throw httpError(404, 'Application not found');
  const review = await reviewDetails(id);
  if (app.status !== 'Ready to Apply' || !review.approved) {
    throw httpError(409, 'Approve the final application details first (Review & approve).');
  }
  const support = assistSupport(app.applyUrl);
  if (!support.supported) throw httpError(400, support.reason);
  if (!(await playwrightAvailable())) {
    throw httpError(501, 'Form assist needs Playwright: in backend/ run "npm install playwright".');
  }
  const open = sessions.get(id);
  if (open === 'starting') throw httpError(409, 'The application form is already opening.');
  if (open && !open.isClosed()) {
    await open.bringToFront().catch(() => {});
    throw httpError(409, 'This application is already open in the assistant browser.');
  }
  sessions.set(id, 'starting'); // reserve the slot: a double click must not open two tabs

  let page;
  try {
    const profile = await Profile.current(true);
    // The resume goes to the page straight from memory: it is never written to a temporary file.
    // The tailored copy of the user's own .docx when they chose it (same file name as the original).
    const tailored = await tailoredUpload(app, profile);
    const resumeFile = tailored.use
      ? tailored.file
      : profile.resume?.file?.length && review.resumeFile
        ? { name: review.resumeFile, mimeType: profile.resume.mimeType || 'application/octet-stream', buffer: profile.resume.file }
        : undefined;

    page = await newPage();
    const tab = page;
    sessions.set(id, tab);
    tab.on('close', () => {
      if (sessions.get(id) === tab) sessions.delete(id);
    });

    await page.goto(app.applyUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('form', { timeout: 15000 }).catch(() => {});
    if (/login|signin|sign-in|auth/i.test(new URL(page.url()).pathname)) {
      return { opened: true, filled: [], notFilled: [], notes: ['The site sent you to a sign-in page. Sign-ins are never automated; continue manually.'] };
    }

    const usingTailored = !tailored.use && app.resumeVersion?.startsWith('Tailored');
    const report = await fillApplicationForm(page, {
      ...review.applicant,
      currentCompany: profile.companies?.[0]?.endDate?.match(/present|current/i) ? profile.companies[0].name : '',
      coverLetter: review.coverLetter,
      answers: review.answers,
      resumeFile,
    });
    if (tailored.use) report.notes.unshift(`Uploaded your tailored resume (${tailored.file.name}).`);
    else if (tailored.stale) report.notes.unshift('Your tailored resume was made from an older upload, so your current original resume was uploaded. Tailor it again to use a tailored one.');
    else if (usingTailored) report.notes.unshift('You chose the tailored resume: the original file was uploaded. Replace it with your exported tailored version if you made one.');
    return { opened: true, ...report };
  } catch (err) {
    // Nothing half-open is left behind: close this tab (the shared window stays) and free the slot.
    sessions.delete(id);
    await page?.close().catch(() => {});
    if (err.status) throw err;
    throw httpError(502, `Could not open the application page: ${String(err.message).split('\n')[0]}`, 'ASSIST_FAILED');
  }
}

// ---------------------------------------------------------------- queue helpers

// Pages ATS forms show after a successful submit.
const SUBMITTED_URL = /\/(confirmation|thanks|thank-you|thank_you|submitted|application-submitted|success)\b/i;
const SUBMITTED_TEXT = /thank you for (applying|your (application|interest))|application (has been |was )?(submitted|received)|we('|’)ve received your application/i;

/** Is this application's form open, and does the page look like it was submitted? Never clicks anything. */
export async function assistState(id) {
  const page = sessions.get(String(id));
  if (!page || page === 'starting' || page.isClosed()) return { open: false };
  let submitted = false;
  try {
    submitted = SUBMITTED_URL.test(new URL(page.url()).pathname) || SUBMITTED_TEXT.test((await page.locator('body').innerText({ timeout: 2000 })).slice(0, 5000));
  } catch {
    /* the page may be navigating */
  }
  return { open: true, submitted };
}

/** Closes this application's tab, if it is open (the shared window stays). */
export async function closeAssist(id) {
  const page = sessions.get(String(id));
  sessions.delete(String(id));
  if (page && page !== 'starting' && !page.isClosed()) await page.close().catch(() => {});
}
