import { useEffect, useState } from 'react';
import { getStats, listJobs, listApplications } from '../services/api.js';
import { button, Section } from '../components/form.jsx';
import { PageHeader, Loading, ErrorNote, StatusTag, Empty, ScoreRing, ScoreText, plural, ago } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

/** The one thing worth doing now. */
function nextStep(stats, apps) {
  const ready = apps.find((a) => a.status === 'Ready to Apply');
  const draft = apps.find((a) => a.status === 'Saved');
  if (!stats.totalJobs) return ['Find your first jobs', 'Look through company career pages and job boards for jobs that fit your profile.', 'Find jobs', '/find'];
  if (stats.unmatched) return [`Score ${plural(stats.unmatched, 'new job')}`, 'See how well they fit before you read them.', 'Go to jobs', '/find'];
  if (stats.followUpsDue) return [`Follow up with ${plural(stats.followUpsDue, 'person', 'people')}`, 'They have not replied yet. The next message is ready for you to check and send.', 'Open outreach', '/outreach'];
  if (ready) return [`Send your application to ${ready.company || 'the employer'}`, `${ready.jobTitle}: everything is approved. Open the form and send it.`, 'Open it', `/applications/${ready._id}`];
  if (draft) return [`Finish your application to ${draft.company || 'the employer'}`, `${draft.jobTitle}: check the letter and answers, then approve them.`, 'Continue', `/applications/${draft._id}`];
  return ['Pick a job to apply to', 'Your best matches are at the top of the list.', 'See matches', '/find'];
}

const GUIDE = [
  ['Check your profile', 'Your resume, skills and contact details.', '/profile', 'My profile'],
  ['Say what job you want', 'Job titles, places and pay.', '/settings', 'Settings'],
  ['Find jobs', 'Each one gets a score for how well it fits you.', '/find', 'Jobs'],
  ['Prepare and send', 'Open a job, press "Prepare application", check it, and send it yourself.', '/applications', 'Applications'],
];
/** Which page does what, in the order you need them. Open until the first application is sent. */
function Guide({ open }) {
  return (
    <details open={open} className="group mt-6 rounded-2xl border border-line bg-card shadow-card">
      <summary className="flex min-h-14 items-center justify-between gap-3 px-5 text-lg font-bold sm:px-6">How it works<Icon name="down" className="text-soft transition-transform group-open:rotate-180" /></summary>
      <ol className="grid gap-x-6 gap-y-5 border-t border-line p-5 sm:grid-cols-2 sm:p-6 xl:grid-cols-4">
        {GUIDE.map(([title, text, href, page], i) => (
          <li key={href} className="flex gap-3">
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-pine-tint text-sm font-bold text-pine-dark">{i + 1}</span>
            <div><p className="font-semibold">{title}</p><p className="text-soft">{text}</p><a href={`#${href}`} className={`${button.link} mt-1`}>Open {page}</a></div>
          </li>
        ))}
      </ol>
    </details>
  );
}

function Stat({ value, label, href }) {
  return (
    <a href={href} className="group rounded-xl px-3 py-2 hover:bg-ink/5">
      <span className="block text-3xl font-bold tabular-nums">{value}</span>
      <span className="text-soft group-hover:text-ink">{label}</span>
    </a>
  );
}

export default function DashboardPage({ profile }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([getStats(), listJobs({ applicationStatus: 'none', minScore: 65, limit: 5 }), listApplications()])
      .then(([stats, { jobs }, { applications }]) => setData({ stats, jobs, apps: applications }))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const { stats, jobs, apps } = data;
  const [title, text, action, href] = nextStep(stats, apps);
  const first = (profile.fullName ?? '').split(' ')[0];

  return (
    <>
      <PageHeader title={first ? `Hello, ${first}` : 'Hello'} />
      <section aria-label="Next step" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-2xl bg-pine p-5 text-white sm:p-7">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-sm font-semibold text-sun-tint">Your next step</p>
          <h2 className="mt-1 text-xl font-bold sm:text-2xl">{title}</h2>
          <p className="mt-1 text-white/85">{text}</p>
        </div>
        <a href={`#${href}`} className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-white px-5 font-bold text-pine-dark hover:bg-pine-tint">{action}<Icon name="right" size={18} /></a>
      </section>

      <Guide open={!stats.submitted} />

      <div className="-mx-3 my-6 grid grid-cols-2 gap-x-2 gap-y-3 sm:grid-cols-4">
        <Stat value={stats.totalJobs} label={stats.totalJobs === 1 ? 'job found' : 'jobs found'} href="#/find" />
        <Stat value={stats.excellent + stats.good} label="good or great matches" href="#/find/good" />
        <Stat value={stats.submitted} label={stats.submitted === 1 ? 'application sent' : 'applications sent'} href="#/applications" />
        <Stat value={stats.statusCounts.Interview ?? 0} label={stats.statusCounts.Interview === 1 ? 'interview' : 'interviews'} href="#/applications" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[3fr_2fr]">
        <Section title="Best matches you haven't started" action={jobs.length > 0 && <a href="#/find" className={button.link}>All jobs</a>}>
          {jobs.length === 0 ? <Empty icon="search" title="Nothing new here" action={<a href="#/find" className={button.secondary}>Look for jobs</a>}>Jobs that score 65 or more, and that you haven't saved, show up here.</Empty> : (
            <ul className="-my-3 divide-y divide-line">
              {jobs.map((j) => (
                <li key={j._id} className="flex items-center gap-4 py-3">
                  <ScoreRing match={j.match} size={48} />
                  <div className="min-w-0 flex-1">
                    <a href={`#/jobs/${j._id}`} className="font-semibold hover:underline">{j.title}</a>
                    <p className="text-sm text-soft">{[j.company, j.location].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="hidden sm:block"><ScoreText match={j.match} /></span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Recent applications" action={apps.length > 0 && <a href="#/applications" className={button.link}>All applications</a>}>
          {apps.length === 0 ? <Empty icon="list" title="No applications yet">Open a job you like and choose "Prepare application".</Empty> : (
            <ul className="-my-3 divide-y divide-line">
              {apps.slice(0, 5).map((a) => (
                <li key={a._id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <a href={`#/applications/${a._id}`} className="font-semibold hover:underline">{a.jobTitle}</a>
                    <p className="text-sm text-soft">{a.company}{a.appliedAt && ` · sent ${ago(a.appliedAt)}`}</p>
                  </div>
                  <StatusTag status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
