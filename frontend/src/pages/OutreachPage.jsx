import { useCallback, useEffect, useState } from 'react';
import { addContact, getOutreach, saveOutreachSettings, skipOutreachJob } from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { button, Check, Field, inputBase, Section } from '../components/form.jsx';
import { Button, Empty, ErrorNote, Loading, PageHeader, ScoreRing, plural } from '../components/ui.jsx';
import ContactCard from '../components/ContactCard.jsx';
import ContactForm from '../components/ContactForm.jsx';

function JobBlock({ job, data, reload }) {
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction();
  const full = job.people.length >= data.limits.people;
  const add = async (person) => { await addContact(job._id, person); await reload(); setAdding(false); };
  return (
    <article className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5" aria-label={`${job.title} at ${job.company}`}>
      <div className="flex gap-4">
        <ScoreRing match={job.match} />
        <div className="min-w-0 flex-1">
          <h3 className="font-bold leading-snug"><a href={`#/jobs/${job._id}`} className="hover:underline">{job.title}</a></h3>
          <p className="text-soft">{[job.company, job.location].filter(Boolean).join(' · ')}</p>
          <p className="text-sm text-soft">{job.people.length} of {data.limits.people} people added</p>
        </div>
      </div>
      {job.people.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {job.people.map((p) => <ContactCard key={p._id} person={p} day={data.day} followUps={data.settings.followUpDays.length} startOpen={!p.sends.length} reload={reload} />)}
        </ul>
      )}
      {!full && job.found.length > 0 && (
        <div className="mt-3 rounded-xl bg-leaf-tint px-4 py-3">
          <p className="text-sm font-semibold text-leaf">Written in the job posting</p>
          {job.found.map((email) => (
            <div key={email} className="mt-1 flex flex-wrap items-center gap-2"><span className="min-w-0 break-all">{email}</span>
              <Button kind="secondary" busy={busy === email} disabled={!!busy} onClick={() => run(email, () => add({ email, kind: 'recruiter' }))}>Add<span className="sr-only"> {email}</span></Button></div>
          ))}
        </div>
      )}
      <div className="mt-4">
        {adding ? <ContactForm job={job} save={add} onClose={() => setAdding(false)} /> : (
          <div className="flex flex-wrap gap-2">
            {!full && <Button kind={job.people.length ? 'secondary' : 'primary'} icon="plus" onClick={() => setAdding(true)}>Add a person</Button>}
            {!job.people.length && <Button kind="quiet" busy={busy === 'skip'} disabled={!!busy} onClick={() => run('skip', async () => { await skipOutreachJob(job._id); await reload(); })}>Not this job</Button>}
          </div>
        )}
      </div>
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
    </article>
  );
}

const PLANS = [['', 'Never'], ['5', 'Once, after 5 days'], ['3,7', 'After 3 and 7 days'], ['4,10', 'After 4 and 10 days'], ['3,7,14', 'After 3, 7 and 14 days']];
function FollowUpPlan({ settings, reload }) {
  const { busy, error, run } = useAction();
  const save = (patch) => run('save', async () => { await saveOutreachSettings({ ...settings, ...patch }); await reload(); });
  const value = settings.followUpDays.join(',');
  return (
    <Section title="When to follow up" intro="Counted from your first message. A change counts for messages you send from now on.">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label="Follow up"><select className={`${inputBase} pr-10`} disabled={!!busy} value={value} onChange={(e) => save({ followUpDays: e.target.value ? e.target.value.split(',').map(Number) : [] })}>
          {PLANS.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select></Field>
        <div className="pb-2.5"><Check checked={settings.skipWeekends} disabled={!!busy} onChange={(skipWeekends) => save({ skipWeekends })}>Move weekend days to Monday</Check></div>
      </div>
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
    </Section>
  );
}

export default function OutreachPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => getOutreach().then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { reload(); }, [reload]);

  if (!data) return error ? <ErrorNote action={<Button kind="secondary" onClick={reload}>Try again</Button>}>{error}</ErrorNote> : <Loading />;
  const people = (title, intro, list, startOpen = false) => list.length > 0 && (
    <Section title={`${title} (${list.length})`} intro={intro}>
      <ul className="-my-4 divide-y divide-line">{list.map((p) => <ContactCard key={p._id} person={p} day={data.day} followUps={data.settings.followUpDays.length} showJob startOpen={startOpen} reload={reload} />)}</ul>
    </Section>
  );
  return (
    <>
      <PageHeader title="Outreach">Write to a few people at the companies you like best. The app writes a first version and reminds you to follow up. You send every message yourself.</PageHeader>
      <div className="space-y-6">
        <ErrorNote>{error}</ErrorNote>
        {people('Follow up today', 'They have not replied yet.', data.due, true)}
        <section aria-label="Today's jobs">
          <h2 className="text-lg font-bold">Today's jobs</h2>
          <p className="mb-3 text-soft">{data.jobs.length ? `Your ${plural(data.jobs.length, 'best match', 'best matches')} where you have not written to anyone. New ones come tomorrow.` : ''}</p>
          {data.jobs.length === 0 ? <Empty icon="chat" title="No jobs for today" action={<a href="#/find" className={button.primary}>Find jobs</a>}>Jobs that score 65 or more show up here. Find and score new jobs first.</Empty>
            : <div className="grid items-start gap-4 xl:grid-cols-2">{data.jobs.map((j) => <JobBlock key={j._id} job={j} data={data} reload={reload} />)}</div>}
        </section>
        {people('Not sent yet', 'People you added on an earlier day.', data.unsent)}
        {people('Waiting for a reply', '', data.waiting)}
        {people('Finished', '', data.finished)}
        <FollowUpPlan settings={data.settings} reload={reload} />
      </div>
    </>
  );
}
