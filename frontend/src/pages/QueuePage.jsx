import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getQueue, addBestToQueue, answerQueueQuestion, approveQueue, openNextInQueue, queueItemStatus,
  markQueueItemDone, skipQueueItem, requeueItem, removeQueueItem, clearFinishedQueue, tailorQueue, tailoredFileUrl,
} from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { button, inputBase, input, Check, Field, Section } from '../components/form.jsx';
import { Button, CopyButton, Empty, ErrorNote, Loading, Notice, PageHeader, ScoreRing, Tag, external, plural, webLink } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const READINESS = {
  'needs-answers': ['Needs your answer', 'bg-sun-tint text-sun-ink'],
  'needs-approval': ['Ready to check', 'bg-sky-tint text-sky'],
  approved: ['Approved', 'bg-leaf-tint text-leaf'],
  done: ['Sent', 'bg-page text-soft'],
};
const matchOf = ({ application: a }) => (a.score != null ? { status: 'scored', score: a.score, category: a.category } : null);
const placeOf = ({ application: a }) => [a.company, a.location].filter(Boolean).join(' · ');

/** A question the profile can't answer, asked by one or more jobs: one answer fills them all. */
function SharedQuestion({ q, onSaved }) {
  const [answer, setAnswer] = useState('');
  const { busy, error, run } = useAction();
  const n = q.itemIds.length;
  return (
    <form className="space-y-3 py-5 first:pt-0 last:pb-0" onSubmit={(e) => { e.preventDefault(); run('save', async () => { await answerQueueQuestion(q.question, answer); await onSaved(); }); }}>
      <Field label={q.question.replaceAll('{company}', 'the company')} hint={`Asked by ${plural(n, 'job')}.${n > 1 ? " Write {company} where the company's name should go." : ''}`}>
        <textarea className={input} rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" kind="secondary" busy={!!busy} busyLabel="Saving…" disabled={!answer.trim()}>{n > 1 ? `Use for all ${n}` : 'Save answer'}</Button>
    </form>
  );
}

function Materials({ item }) {
  const rows = [['Cover letter', item.coverLetter], ...item.answers.map((a) => [a.question, a.answer])];
  return (
    <dl className="space-y-4">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="flex items-start justify-between gap-3 font-semibold">{k}<CopyButton text={v} what={k} /></dt>
          <dd className={`mt-0.5 max-w-prose whitespace-pre-line ${v ? '' : 'text-sun-ink'}`}>{v || 'Not answered yet'}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The application being sent right now. */
function Current({ item, busy, onDone, onSkip, onLater }) {
  const { demo } = useAppInfo();
  const [hint, setHint] = useState(null);
  const r = item.report ?? {};
  const manual = item.mode === 'manual' || r.manual || r.opened === false;
  const link = webLink(item.application.applyUrl);

  // Ask every few seconds whether the page looks submitted (only a hint: you decide).
  useEffect(() => {
    if (manual) return undefined;
    const t = setInterval(() => queueItemStatus(item._id).then(setHint).catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [item._id, manual]);

  return (
    <section aria-labelledby="current" className="rounded-2xl border-2 border-pine bg-card p-5 shadow-card sm:p-6">
      <p className="text-sm font-semibold text-pine">Sending now</p>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <ScoreRing match={matchOf(item)} />
        <div className="min-w-0 flex-1 basis-52"><h2 id="current" className="text-lg font-bold">{item.application.jobTitle}</h2><p className="text-soft">{placeOf(item)}</p></div>
        {link && <a href={link} {...external} className={manual ? button.primary : button.secondary}>Open the form<Icon name="out" size={15} /></a>}
      </div>
      <div className="mt-4 space-y-3">
        {demo ? <p>This is a made-up job, so there is no real form. With a real one you open it here, copy your text into it and press Submit.</p>
          : manual ? <p>{link ? 'Open the form, copy your text into it, and press Submit there.' : 'This job has no link. Look for it on the employer\'s website.'}</p>
          : <p>The form is open in a separate browser window. Check every field there, then press Submit in that window.</p>}
        {!demo && r.filled?.length > 0 && <p><b>Filled in:</b> {r.filled.join(', ')}</p>}
        {!demo && r.notFilled?.length > 0 && <p><b>Please fill in yourself:</b> {r.notFilled.join(', ')}</p>}
        {!demo && r.notes?.length > 0 && <ul className="list-disc pl-5 text-soft">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {!busy && hint?.submitted && <Notice tone="good" title="The page says it was received">Press "I sent it" to go on.</Notice>}
        {!busy && hint && !hint.open && !manual && <Notice tone="todo">The window with the form was closed.</Notice>}
        {busy && <p role="status" className="flex items-center gap-2 text-soft"><Icon name="spinner" />Working. Opening a form can take up to 20 seconds.</p>}
      </div>
      <details className="group mt-4 border-t border-line pt-3">
        <summary className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-pine">Text to copy<Icon name="down" size={16} className="transition-transform group-open:rotate-180" /></summary>
        <div className="mt-3"><Materials item={item} /></div>
      </details>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button icon="check" disabled={busy} onClick={onDone}>I sent it</Button>
        <Button kind="secondary" disabled={busy} onClick={onLater}>Do it later</Button>
        <Button kind="quiet" disabled={busy} onClick={onSkip}>Skip this job</Button>
      </div>
    </section>
  );
}

function Row({ item, busy, onRemove, onRequeue }) {
  const [label, tone] = item.state === 'skipped' ? ['Skipped', 'bg-page text-soft'] : READINESS[item.state === 'done' ? 'done' : item.readiness];
  return (
    <li>
      <details className="group">
        <summary className="flex items-center gap-4 px-4 py-3 hover:bg-page/70 sm:px-5">
          <ScoreRing match={matchOf(item)} size={44} />
          <span className="min-w-0 flex-1"><span className="block font-semibold">{item.application.jobTitle}</span><span className="block text-sm text-soft">{placeOf(item)}</span></span>
          <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
            {item.tailored?.exists && <span className="hidden sm:block"><Tag tone={item.tailored.fresh ? 'bg-pine-tint text-pine-dark' : 'bg-sun-tint text-sun-ink'}>{item.tailored.custom ? 'Your own file' : item.tailored.fresh ? 'Own resume version' : 'Old resume version'}</Tag></span>}
            <Tag tone={tone}>{label}</Tag>
          </span>
          <Icon name="down" className="text-soft transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-5 border-t border-line bg-page/50 px-4 py-5 sm:px-5">
          {item.warnings.length > 0 && <Notice tone="todo" title="Please check"><ul className="list-disc pl-5">{item.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
          <Materials item={item} />
          {item.resumeVersion && <p className="text-soft">Resume to send: <span className="text-ink">{item.resumeVersion}</span>{item.tailored?.exists && !item.tailored.custom && <> · <a className="font-semibold text-pine underline underline-offset-4" href={tailoredFileUrl(item.application._id, 'docx')} download>Download</a></>}</p>}
          <div className="flex flex-wrap gap-2">
            <a href={`#/applications/${item.application._id}`} className={button.secondary}>Edit</a>
            {item.state === 'skipped' && <Button kind="secondary" disabled={busy} onClick={onRequeue}>Put back on the list</Button>}
            <Button kind="quiet" disabled={busy} onClick={onRemove}>Take off the list</Button>
          </div>
        </div>
      </details>
    </li>
  );
}

function AddBest({ busy, disabled, onAdd }) {
  const [minScore, setMinScore] = useState(65);
  const [limit, setLimit] = useState(10);
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); onAdd(minScore, limit); }}>
      <Field label="Add up to"><select className={`${inputBase} w-32`} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} jobs</option>)}</select></Field>
      <Field label="That are"><select className={`${inputBase} w-44`} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))}><option value="80">Great (80+)</option><option value="65">Good (65+)</option><option value="45">Fair (45+)</option></select></Field>
      <Button type="submit" kind="secondary" busy={busy} busyLabel="Preparing…" disabled={disabled}>Add my best matches</Button>
    </form>
  );
}

export default function QueuePage() {
  const [data, setData] = useState(null);
  const [notice, setNotice] = useState(null);
  const [reviewed, setReviewed] = useState(false);
  const { busy, error, run: act, setError } = useAction();
  const mounted = useRef(true);

  const load = useCallback(() => getQueue().then((d) => { if (mounted.current) setData(d); }), []);
  useEffect(() => {
    mounted.current = true;
    load().catch((e) => setError(e.message));
    return () => { mounted.current = false; };
  }, [load, setError]);

  const run = (name, fn) => { setNotice(null); return act(name, async () => { try { await fn(); } finally { await load(); } }); };
  /** "3 added", plus the first reason if some could not be done. */
  const report = (results, ok, text) => {
    const bad = results.filter((r) => r.error);
    setNotice({ tone: bad.length ? 'todo' : 'good', text: `${text(results.filter(ok).length)}${bad.length ? ` ${plural(bad.length, 'job')} could not be done: ${bad[0].error}` : ''}` });
  };
  const addBest = (minScore, limit) => run('add', async () => {
    const r = await addBestToQueue(minScore, limit);
    if (r.message) setNotice({ tone: 'info', text: 'No other job scores that high. Find new jobs, or choose a lower score.' });
    else report(r.results, (x) => x.added, (n) => `${plural(n, 'job')} added.`);
  });
  const tailorAll = () => run('tailor', async () => report((await tailorQueue()).results, (x) => x.tailored, (n) => (n ? `${plural(n, 'resume version')} made.` : 'Every job already has its own version.')));
  const approveAll = () => run('approve', async () => { report((await approveQueue()).results, (x) => x.approved, (n) => `${plural(n, 'application')} approved.`); setReviewed(false); });
  const next = async () => { const r = await openNextInQueue(); if (!r.item) setNotice({ tone: 'good', text: 'Nothing else is approved. You are done for now.' }); };
  const finish = (fn, id) => run('finish', async () => { await fn(id); await next(); });

  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <Loading />;
  const { items, questions, canTailor } = data;
  const current = items.find((i) => i.state === 'open');
  const waiting = items.filter((i) => i.state === 'queued');
  const finished = items.filter((i) => i.state === 'done' || i.state === 'skipped');
  const toCheck = waiting.filter((i) => i.readiness === 'needs-approval').length;
  const approved = waiting.filter((i) => i.readiness === 'approved').length;
  const withoutVersion = waiting.filter((i) => !(i.tailored?.exists && i.tailored.fresh)).length;
  const row = (i) => <Row key={i._id} item={i} busy={!!busy} onRemove={() => run('remove', () => removeQueueItem(i._id))} onRequeue={() => run('requeue', () => requeueItem(i._id))} />;

  return (
    <>
      <PageHeader title="Apply list">Apply to several jobs in one go: answer shared questions once, check everything, then send them one by one.</PageHeader>
      <div className="space-y-6">
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        <ErrorNote>{error}</ErrorNote>

        {current && (
          <Current item={current} busy={!!busy} onDone={() => finish(markQueueItemDone, current._id)} onSkip={() => finish(skipQueueItem, current._id)} onLater={() => run('later', () => requeueItem(current._id))} />
        )}
        {!current && approved > 0 && (
          <Notice tone="good" title={`${plural(approved, 'application')} approved`} action={<Button busy={busy === 'next'} busyLabel="Opening…" disabled={!!busy} onClick={() => run('next', next)}>Start sending</Button>}>They come up one at a time. You press Submit on each form yourself.</Notice>
        )}

        {questions.length > 0 && (
          <Section title={`${plural(questions.length, 'question')} for you`} intro="Your profile has no answer for these. Your answers are saved for next time.">
            <div className="divide-y divide-line">{questions.map((q) => <SharedQuestion key={q.question} q={q} onSaved={load} />)}</div>
          </Section>
        )}

        {waiting.length > 0 && (
          <section aria-labelledby="waiting" className="rounded-2xl border border-line bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
              <div><h2 id="waiting" className="text-lg font-bold">{plural(waiting.length, 'job')} on the list</h2><p className="text-soft">Open one to read its letter and answers.</p></div>
              {canTailor && withoutVersion > 0 && <Button kind="secondary" busy={busy === 'tailor'} busyLabel="Making them…" disabled={!!busy} onClick={tailorAll}>Make a resume version for each</Button>}
            </div>
            <ul className="divide-y divide-line border-t border-line">{waiting.map(row)}</ul>
            {toCheck > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line px-4 py-4 sm:px-5">
                <Check checked={reviewed} onChange={setReviewed}>I read {toCheck === 1 ? 'the application that is' : `the ${toCheck} applications that are`} ready to check, and {toCheck === 1 ? 'it is' : 'they are'} true.</Check>
                <Button busy={busy === 'approve'} busyLabel="Saving…" disabled={!reviewed || !!busy} onClick={approveAll}>Approve {toCheck === 1 ? 'it' : `all ${toCheck}`}</Button>
              </div>
            )}
          </section>
        )}

        {!waiting.length && !current && <Empty icon="send" title="Your list is empty" action={<a href="#/find" className={button.secondary}>Choose jobs myself</a>}>Add your best matches below, or use "Add to apply list" on any job.</Empty>}
        <Section title="Add more jobs" intro="Leaves out jobs you already applied to, hid, or listed."><AddBest busy={busy === 'add'} disabled={!!busy} onAdd={addBest} /></Section>

        {finished.length > 0 && (
          <section aria-labelledby="finished" className="rounded-2xl border border-line bg-card shadow-card">
            <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5"><h2 id="finished" className="text-lg font-bold">Finished</h2><Button kind="quiet" disabled={!!busy} onClick={() => run('clear', clearFinishedQueue)}>Clear</Button></div>
            <ul className="divide-y divide-line border-t border-line">{finished.map(row)}</ul>
          </section>
        )}
      </div>
    </>
  );
}
