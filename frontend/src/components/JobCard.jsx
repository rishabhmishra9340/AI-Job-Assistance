import { useState } from 'react';
import { saveJobApplication, addToQueue } from '../services/api.js';
import { navigate } from '../hooks/useHashRoute.js';
import { useAction } from '../hooks/useAction.js';
import { button } from './form.jsx';
import { ScoreRing, ScoreText, StatusTag, Tag, Button, ErrorNote, ago, WORK_MODE } from './ui.jsx';

const few = (items, n = 4) => `${items.slice(0, n).join(', ')}${items.length > n ? ` and ${items.length - n} more` : ''}`;

/** One job in a list: does it fit, why, and what to do next. */
export default function JobCard({ job, onChanged }) {
  const { busy, error, run, setError } = useAction();
  const [listed, setListed] = useState('');
  const m = job.match;
  const app = job.application;
  const meta = [job.company, job.location, !/remote/i.test(job.location ?? '') || job.workMode !== 'remote' ? WORK_MODE[job.workMode] : ''].filter(Boolean).join(' · ');

  const open = () => run('open', async () => navigate(`/applications/${app?._id ?? (await saveJobApplication(job._id)).application._id}`));
  const save = () => run('save', async () => {
    const { application } = await saveJobApplication(job._id);
    onChanged?.({ ...job, application: { _id: application._id, status: application.status } });
  });
  const addToList = () => run('list', async () => {
    const [r] = (await addToQueue([job._id])).results;
    if (r.error) return setError(r.error);
    setListed(r.added ? 'On your apply list' : r.skipped);
    return undefined;
  });

  return (
    <article className="flex flex-col rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
      <div className="flex gap-4">
        <ScoreRing match={m} />
        <div className="min-w-0 flex-1">
          <h3 className="font-bold leading-snug"><a href={`#/jobs/${job._id}`} className="hover:underline">{job.title}</a></h3>
          <p className="text-soft">{meta}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <ScoreText match={m} />
            {job.postedAt && <span className="text-sm text-soft">Posted {ago(job.postedAt)}</span>}
            <StatusTag status={app?.status} />
            {m?.stale && <Tag tone="bg-sun-tint text-sun-ink">Old score</Tag>}
          </div>
        </div>
      </div>
      {m?.status === 'scored' && (
        <dl className="mt-3 space-y-1 text-sm">
          {m.matchingSkills?.length > 0 && <div><dt className="inline font-semibold text-leaf">You have: </dt><dd className="inline">{few(m.matchingSkills)}</dd></div>}
          {m.missingSkills?.length > 0 && <div><dt className="inline font-semibold text-rust">Missing: </dt><dd className="inline">{few(m.missingSkills, 3)}</dd></div>}
        </dl>
      )}
      {m?.status === 'filtered' && <p className="mt-3 text-sm text-soft">{m.explanation}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <Button kind="secondary" busy={busy === 'open'} busyLabel="Opening…" disabled={!!busy} onClick={open}>{app ? 'Open application' : 'Prepare application'}</Button>
        {!app && <Button kind="quiet" busy={busy === 'save'} busyLabel="Saving…" disabled={!!busy} onClick={save}>Save</Button>}
        {listed ? <a href="#/queue" className={`${button.link} px-2 text-sm`} role="status">{listed}</a>
          : (!app || app.status === 'Saved' || app.status === 'Ready to Apply') && (
            <Button kind="quiet" busy={busy === 'list'} busyLabel="Adding…" disabled={!!busy} onClick={addToList}>Add to apply list</Button>
          )}
      </div>
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
    </article>
  );
}
