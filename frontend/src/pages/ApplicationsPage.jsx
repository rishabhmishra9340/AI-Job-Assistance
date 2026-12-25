import { useCallback, useEffect, useRef, useState } from 'react';
import { listApplications, updateApplication, deleteApplication } from '../services/api.js';
import { useDebounced } from '../hooks/useDebounced.js';
import { input, inputBase, button, Field } from '../components/form.jsx';
import { Button, Empty, ErrorNote, Loading, PageHeader, STATUS, SUBMITTED, StatusTag, ago, confirmAction, plural } from '../components/ui.jsx';

function Row({ app, onChange, onRemove }) {
  const [notes, setNotes] = useState(app.notes ?? '');
  const sent = SUBMITTED.includes(app.status);
  return (
    <li className="grid gap-x-6 gap-y-3 p-4 sm:p-5 lg:grid-cols-[1.4fr_11rem_1.2fr_auto] lg:items-center">
      <div className="min-w-0">
        <a href={`#/applications/${app._id}`} className="font-bold hover:underline">{app.jobTitle}</a>
        <p className="text-soft">{app.company}{app.job?.match?.score != null && ` · score ${app.job.match.score}`}</p>
        <p className="text-sm text-soft">{sent ? `Sent ${ago(app.appliedAt) || '(date not known)'}` : 'Not sent yet'}</p>
      </div>
      {!sent ? <div><StatusTag status={app.status} /></div> : <label>
        <span className="sr-only">Status of {app.jobTitle}</span>
        <select className={input} value={app.status} onChange={(e) => onChange({ status: e.target.value })}>
          {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
        </select>
      </label>}
      <label>
        <span className="sr-only">Notes about {app.jobTitle}</span>
        <textarea className={input} rows={2} value={notes} placeholder="Add a note" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (app.notes ?? '') && onChange({ notes })} />
      </label>
      <div className="flex gap-1">
        <a href={`#/applications/${app._id}`} className={`${sent ? button.secondary : button.primary} w-28`}>{sent ? 'Open' : 'Continue'}<span className="sr-only"> {app.jobTitle}</span></a>
        <Button kind="quiet" onClick={onRemove}>Remove<span className="sr-only"> {app.jobTitle}</span></Button>
      </div>
    </li>
  );
}

export default function ApplicationsPage() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [apps, setApps] = useState(null);
  const [error, setError] = useState('');
  const query = useDebounced(q);
  const latest = useRef(0);

  const load = useCallback(() => {
    const mine = ++latest.current;
    return listApplications({ ...(status && { status }), ...(query && { q: query }) })
      .then((d) => { if (mine === latest.current) { setApps(d.applications); setError(''); } })
      .catch((e) => mine === latest.current && setError(e.message));
  }, [status, query]);
  useEffect(() => { load(); }, [load]);

  async function change(app, patch) {
    try {
      const { status: s, notes, appliedAt } = await updateApplication(app._id, patch);
      setApps((list) => list.map((a) => (a._id === app._id ? { ...a, status: s, notes, appliedAt } : a)));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  async function remove(app) {
    const yes = await confirmAction({ title: 'Remove this application?', body: `The letter, answers and notes for "${app.jobTitle}" are deleted. The job stays in your list.`, yes: 'Remove', danger: true });
    if (!yes) return;
    try {
      await deleteApplication(app._id);
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  const filtered = Boolean(status || query);

  return (
    <>
      <PageHeader title="Applications">Finish the ones that are not sent yet. For the ones you sent, change the status when you hear back.</PageHeader>
      <div className="mb-4 flex flex-wrap gap-3">
        <Field label="Search" className="flex-1 basis-56"><input type="search" className={input} placeholder="Title or company" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        <Field label="Status"><select className={`${inputBase} w-44`} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}</select></Field>
      </div>
      {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
      {apps === null ? !error && <Loading />
        : apps.length === 0 ? (filtered
          ? <Empty icon="list" title="No applications match" action={<Button kind="secondary" onClick={() => { setQ(''); setStatus(''); }}>Clear filters</Button>} />
          : <Empty icon="list" title="No applications yet" action={<a href="#/find" className={button.primary}>See jobs</a>}>Open a job you like and choose "Prepare application".</Empty>)
        : (
          <>
            <p className="mb-2 text-soft" role="status">{plural(apps.length, 'application')}</p>
            <div className="space-y-6">
              {[['To finish', apps.filter((a) => !SUBMITTED.includes(a.status))], ['Already sent', apps.filter((a) => SUBMITTED.includes(a.status))]].map(([title, list]) => list.length > 0 && (
                <section key={title} aria-label={title}>
                  <h2 className="mb-2 text-lg font-bold">{title} <span className="font-normal text-soft">({list.length})</span></h2>
                  <ul className="divide-y divide-line rounded-2xl border border-line bg-card shadow-card">
                    {list.map((a) => <Row key={a._id} app={a} onChange={(patch) => change(a, patch)} onRemove={() => remove(a)} />)}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
    </>
  );
}
