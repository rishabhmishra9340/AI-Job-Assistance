/*
 * Outreach: a few good jobs a day, up to four people at each, and a reminder when it is time to follow up.
 * The app never sends anything, never guesses an email address, and never reads LinkedIn.
 */
import Contact from '../models/Contact.js';
import Job from '../models/Job.js';
import Application from '../models/Application.js';
import Profile from '../models/Profile.js';
import { writeMessage, emailsIn } from './outreach-text.service.js';
import { httpError } from '../utils/errors.js';

export const JOBS_A_DAY = 4;
export const PEOPLE_A_JOB = 4;
const MIN_SCORE = 65; // "Good match" and better
const CLOSED = ['Interview', 'Rejected', 'No Response']; // nothing left to ask for

// ---------------------------------------------------------------- days

export function addDays(day, n, skipWeekends) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  while (skipWeekends && [0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The day of the next follow-up, counted from the last message really sent; null when none are left. */
function nextDay(sends, { followUpDays, skipWeekends }) {
  const n = sends.length;
  if (!n || n > followUpDays.length) return null;
  return addDays(sends.at(-1).on, followUpDays[n - 1] - (followUpDays[n - 2] ?? 0), skipWeekends);
}

const settingsOf = (profile) => ({ followUpDays: [...(profile.outreach?.followUpDays ?? [3, 7])], skipWeekends: profile.outreach?.skipWeekends ?? true });

async function needProfile() {
  const profile = await Profile.current();
  if (!profile) throw httpError(400, 'Upload a resume first');
  return profile;
}
async function needContact(id) {
  const contact = await Contact.findById(id);
  if (!contact) throw httpError(404, 'Person not found');
  return contact;
}

// ---------------------------------------------------------------- the jobs of the day

/** Tops the day up to four jobs: the best ones, from different companies, where you have not written to anyone. */
async function pickJobs(day) {
  const chosen = await Job.find({ outreachDay: day, status: { $ne: 'hidden' } });
  if (chosen.length < JOBS_A_DAY) {
    const [contacted, closed] = await Promise.all([Contact.distinct('job'), Application.distinct('job', { status: { $in: CLOSED } })]);
    const best = await Job.find({
      _id: { $nin: [...contacted, ...closed, ...chosen.map((j) => j._id)] },
      status: { $ne: 'hidden' }, outreachSkipped: { $ne: true }, 'match.status': 'scored', 'match.score': { $gte: MIN_SCORE },
    }).sort({ 'match.score': -1, postedAt: -1, _id: 1 }).limit(60);
    const companies = new Set(chosen.map((j) => j.company.toLowerCase()));
    const added = [];
    for (const job of best) {
      if (chosen.length + added.length === JOBS_A_DAY) break;
      const company = job.company.toLowerCase();
      if (company && companies.has(company)) continue;
      companies.add(company);
      added.push(job);
    }
    if (added.length) await Job.updateMany({ _id: { $in: added.map((j) => j._id) } }, { $set: { outreachDay: day } });
    chosen.push(...added);
  }
  // The id settles equal scores, so the jobs never change places while you work.
  return chosen.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0) || String(a._id).localeCompare(String(b._id)));
}

// ---------------------------------------------------------------- what the page shows

export async function overview(day) {
  const profile = await needProfile();
  const settings = settingsOf(profile);
  const jobs = await pickJobs(day);
  const contacts = await Contact.find().sort({ createdAt: 1 });
  const known = new Map(jobs.map((j) => [String(j._id), j]));
  const others = [...new Set(contacts.map((c) => String(c.job)))].filter((id) => !known.has(id));
  for (const j of await Job.find({ _id: { $in: others } })) known.set(String(j._id), j);

  const show = (c) => {
    const job = known.get(String(c.job));
    const written = job && c.status === 'open' && writeMessage({ contact: c, job, profile, followUps: settings.followUpDays.length });
    const others = c.email ? contacts.filter((o) => o !== c && o.email === c.email && o.sends.length).map((o) => o.jobTitle) : [];
    return {
      ...c.toObject(),
      next: written ? { ...written, ...(c.draft?.message && { subject: c.draft.subject ?? written.subject, message: c.draft.message, edited: true }) } : null,
      alsoWrittenFor: others,
    };
  };
  const people = contacts.map(show);
  const today = new Set(jobs.map((j) => String(j._id)));
  const open = people.filter((c) => c.status === 'open');
  const isDue = (c) => c.nextOn && c.nextOn <= day;
  return {
    day,
    settings,
    limits: { jobs: JOBS_A_DAY, people: PEOPLE_A_JOB },
    jobs: jobs.map((j) => {
      const mine = people.filter((c) => String(c.job) === String(j._id));
      return {
        _id: j._id, title: j.title, company: j.company, location: j.location, match: j.match,
        people: mine,
        found: emailsIn(j.description).filter((e) => !mine.some((c) => c.email === e)),
      };
    }),
    due: open.filter(isDue).sort((a, b) => a.nextOn.localeCompare(b.nextOn)),
    unsent: open.filter((c) => !c.sends.length && !today.has(String(c.job))),
    waiting: open.filter((c) => c.sends.length && !isDue(c)).sort((a, b) => (a.nextOn ?? '9').localeCompare(b.nextOn ?? '9')),
    finished: people.filter((c) => c.status !== 'open').reverse(),
  };
}

export const dueCount = (day) => Contact.countDocuments({ status: 'open', nextOn: { $type: 'string', $lte: day } });

// ---------------------------------------------------------------- changes

/** Puts a job on today's list yourself. It may go over the four a day: that is your choice. */
export async function chooseJob(jobId, day) {
  const job = await Job.findByIdAndUpdate(jobId, { outreachDay: day, outreachSkipped: false });
  if (!job) throw httpError(404, 'Job not found');
  return { chosen: true };
}

export async function skipJob(jobId) {
  const job = await Job.findById(jobId);
  if (!job) throw httpError(404, 'Job not found');
  if (await Contact.exists({ job: job._id })) throw httpError(409, 'You added people to this job. Remove them first.');
  await Job.updateOne({ _id: job._id }, { $set: { outreachSkipped: true }, $unset: { outreachDay: 1 } });
  return { skipped: true };
}

const FIELDS = ['name', 'role', 'kind', 'email', 'link'];
/** The given fields, tidied, on top of what is already known about the person. */
async function fieldsFor(jobId, input, before = {}, id = null) {
  const out = Object.fromEntries(FIELDS.map((k) => [k, input[k] === undefined ? before[k] : String(input[k] ?? '').trim()]).filter(([, v]) => v !== undefined));
  if (out.email) out.email = out.email.toLowerCase();
  if (!out.name && !out.email) throw httpError(400, 'Add a name or an email address.');
  if (out.email && await Contact.exists({ job: jobId, email: out.email, ...(id && { _id: { $ne: id } }) })) throw httpError(409, 'This email address is already on the list for this job.');
  return out;
}

export async function addContact(jobId, input) {
  const job = await Job.findById(jobId);
  if (!job) throw httpError(404, 'Job not found');
  if ((await Contact.countDocuments({ job: job._id })) >= PEOPLE_A_JOB) throw httpError(409, `${PEOPLE_A_JOB} people at one company is enough. More looks like spam.`);
  return Contact.create({ ...(await fieldsFor(job._id, input)), job: job._id, jobTitle: job.title, company: job.company });
}

export async function updateContact(id, input) {
  const contact = await needContact(id);
  if (FIELDS.some((k) => input[k] !== undefined)) {
    const fields = await fieldsFor(contact.job, input, contact, contact._id);
    // Another name, purpose or channel needs other words.
    if (['name', 'kind', 'email'].some((k) => fields[k] !== contact[k])) contact.draft = undefined;
    contact.set(fields);
  }
  if (input.draft !== undefined) contact.draft = input.draft?.message?.trim() ? input.draft : undefined;
  if (input.status) {
    contact.status = input.status;
    contact.nextOn = input.status === 'open' ? nextDay(contact.sends, settingsOf(await needProfile())) : null;
  }
  return contact.save();
}

/** You sent the message. `step` is the message you were looking at, so a double click never counts twice. */
export async function markSent(id, { day, step, subject, message }) {
  const contact = await needContact(id);
  const settings = settingsOf(await needProfile());
  const sends = [...contact.sends.map((s) => ({ on: s.on, subject: s.subject, message: s.message })), { on: day, subject: subject ?? '', message }];
  const { modifiedCount } = await Contact.updateOne(
    { _id: contact._id, status: 'open', sends: { $size: step } },
    { $set: { sends, nextOn: nextDay(sends, settings) }, $unset: { draft: 1 } },
  );
  if (!modifiedCount) throw httpError(409, 'This was already marked. Reload the page to see it.');
  return needContact(id);
}

export async function undoSent(id) {
  const contact = await needContact(id);
  if (!contact.sends.length || contact.status !== 'open') throw httpError(409, 'There is nothing to undo.');
  const last = contact.sends.at(-1);
  contact.draft = { subject: last.subject, message: last.message };
  contact.sends.pop();
  contact.nextOn = nextDay(contact.sends, settingsOf(await needProfile()));
  return contact.save();
}

export async function removeContact(id) {
  if (!(await Contact.findByIdAndDelete(id))) throw httpError(404, 'Person not found');
  return { deleted: true, id };
}

export async function saveSettings({ followUpDays, skipWeekends }) {
  const profile = await needProfile();
  profile.outreach = { followUpDays: [...new Set(followUpDays)].sort((a, b) => a - b), skipWeekends };
  await profile.save();
  return settingsOf(profile);
}
