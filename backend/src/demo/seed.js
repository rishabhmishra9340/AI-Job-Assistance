import Profile from '../models/Profile.js';
import Job from '../models/Job.js';
import Application from '../models/Application.js';
import QueueItem from '../models/QueueItem.js';
import TailoredResume from '../models/TailoredResume.js';
import Contact from '../models/Contact.js';
import SourceRun from '../models/SourceRun.js';
import { saveJob } from '../services/job-discovery.service.js';
import { matchJob } from '../services/job-matching.service.js';
import { ensureApplication, generatePackage, updateTracking } from '../services/application.service.js';
import { addContact, addDays, markSent } from '../services/outreach.service.js';
import { startJobs } from './sample-jobs.js';
import { samplePerson } from './sample-person.js';

const daysAgo = (n) => new Date(Date.now() - n * 864e5);

/** A visitor's starting point, made with the same code the app uses: a profile, scored jobs, a few applications. */
export async function seedVisitor() {
  const person = await samplePerson();
  await Profile.create({ ...person, resume: { ...person.resume, uploadedAt: new Date() } });
  const profile = await Profile.current();

  const jobs = await Promise.all(startJobs().map(async (raw) => {
    const { job } = await saveJob(raw, profile);
    return matchJob(job, profile, { force: true });
  }));
  const at = (company) => jobs.find((j) => j.company === company)._id;
  const track = async (company, change) => {
    const { application } = await ensureApplication(at(company));
    if (change.write) await generatePackage(application._id);
    if (change.status) await updateTracking(application._id, { resumeVersion: 'Original resume (Riya-Demo-Resume.docx)', ...change });
  };
  await Promise.all([
    track('Paperkite', { write: true }), // half finished: shows what is still missing
    track('Orchard Street', { write: true, status: 'Interview', appliedAt: daysAgo(6), notes: 'First call on Thursday at 11:00. Ask about the team.' }),
    track('Copper & Co', { write: true, status: 'Applied', appliedAt: daysAgo(3) }),
    track('Sunbeam Learning', { status: 'Rejected', appliedAt: daysAgo(10), notes: 'They wanted someone in Mumbai.' }),
  ]);
  // Someone who was written to yesterday, so the outreach page shows what waiting looks like.
  const contact = await addContact(at('Copper & Co'), { name: 'Asha Example', role: 'Talent Partner', kind: 'recruiter', email: 'asha@example.com' });
  await markSent(contact._id, { day: addDays(new Date().toISOString().slice(0, 10), -1), step: 0, subject: 'Full Stack JavaScript Developer role at Copper & Co', message: 'Hi Asha, is the role still open?' });
}

/** Everything belonging to the current visitor. */
export const removeVisitorData = () =>
  Promise.all([Profile, Job, Application, QueueItem, TailoredResume, SourceRun, Contact].map((Model) => Model.deleteMany({})));
