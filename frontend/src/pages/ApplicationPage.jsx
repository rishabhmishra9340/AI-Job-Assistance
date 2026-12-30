import { useCallback, useEffect, useState } from 'react';
import {
  getApplication, generatePackage, answerQuestions, tailorResume, updatePackage, getReview, approveApplication, markApplied, startFormAssist, updateApplication, getTailoredFile,
} from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { useLeaveGuard } from '../hooks/useHashRoute.js';
import { askToLeave } from '../hooks/useDraft.js';
import TailoredFile from '../components/TailoredFile.jsx';
import TailoredText, { hasTailoredText } from '../components/TailoredText.jsx';
import { input, button, Section, Field, Check, Choices } from '../components/form.jsx';
import { Button, Chips, CopyButton, ErrorNote, Loading, Notice, PageHeader, STATUS, SUBMITTED, StatusTag, confirmAction, external, fmtDate, plural, webLink } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const toLines = (text) => text.split('\n').map((s) => s.trim()).filter(Boolean);
const STEPS = [
  ['Write', 'Letter and answers', 'Answer what only you know and read the letter. Then press "Next: check". Nothing is sent from here.'],
  ['Check', 'Read and approve', 'Read everything once more. If it is right, tick the box and press Approve.'],
  ['Send', 'You press Submit', 'Open the employer\'s form, put your details in and submit it there. Then press "I sent it" here.'],
];

function Stepper({ step, reached, done, onStep }) {
  return (
    <ol className="mb-4 grid grid-cols-3 gap-2">
      {STEPS.map(([label, about], i) => {
        const current = step === i;
        const complete = done > i;
        return (
          <li key={label}>
            <button type="button" disabled={i > reached} aria-current={current ? 'step' : undefined} onClick={() => onStep(i)}
              className={`flex min-h-12 w-full items-center gap-2.5 border-t-4 pt-2 text-left font-semibold disabled:text-soft ${current ? 'border-pine text-pine' : complete ? 'border-pine/40' : 'border-line'}`}>
              <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full text-sm ${current ? 'bg-pine text-white' : complete ? 'bg-pine-tint text-pine' : 'bg-line text-ink'}`}>{complete && !current ? <Icon name="check" size={15} /> : i + 1}</span>
              <span className="leading-tight">{label}<span aria-hidden="true" className="block text-[13px] font-normal text-soft max-sm:hidden">{about}</span></span>{complete && <span className="sr-only"> (done)</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ------------------------------------------------------------------ 1. write

function Write({ app, locked, onSaved, onNext }) {
  const pkg = app.package;
  const [draft, setDraft] = useState(() => pkg && structuredClone({ professionalSummary: pkg.professionalSummary, coverLetter: pkg.coverLetter, resume: pkg.resume, answers: pkg.answers }));
  const [dirty, setDirty] = useState(false);
  const [questions, setQuestions] = useState('');
  const [file, setFile] = useState(null);
  const { busy, error, run } = useAction();
  const hasPackage = Boolean(pkg);
  useLeaveGuard(dirty, askToLeave);
  useEffect(() => { if (hasPackage) getTailoredFile(app._id).then(setFile).catch(() => setFile(null)); }, [app._id, hasPackage]);

  // Skills added to the resume after the letter was written are not "missing from your profile" any more.
  const isAdded = (skill) => file?.added?.some((a) => a.skill === skill);
  const gaps = (pkg?.gaps ?? []).filter((s) => !isAdded(s));
  const newlyAdded = (pkg?.gaps ?? []).filter(isAdded);

  const edit = (fn) => {
    setDraft((d) => { const next = structuredClone(d); fn(next); return next; });
    setDirty(true);
  };
  const save = async () => { await updatePackage(app._id, draft); setDirty(false); };

  if (!pkg) {
    return (
      <Section title="Start with a first draft" intro="A cover letter and answers to common questions, written only from what is in your profile. You can change every word.">
        <Field label="Questions this form asks (optional)" hint="One on each line. You can add more later.">
          <textarea className={input} rows={3} value={questions} disabled={locked} onChange={(e) => setQuestions(e.target.value)} placeholder="Do you have experience with payments?" />
        </Field>
        <div className="mt-4 space-y-3">
          <ErrorNote>{error}</ErrorNote>
          <Button busy={!!busy} busyLabel="Writing…" disabled={locked} onClick={() => run('generate', async () => { await generatePackage(app._id, toLines(questions)); await onSaved(); })}>Write a first draft</Button>
        </div>
      </Section>
    );
  }

  const again = async () => {
    const yes = await confirmAction({ title: 'Write it again?', body: 'The letter and answers are written again from your profile. Your own changes to them are lost.', yes: 'Write again', danger: true });
    if (yes) run('generate', async () => { await generatePackage(app._id, pkg.customQuestions ?? []); setDirty(false); await onSaved(); });
  };
  const addQuestions = () => run('answers', async () => {
    if (dirty) await save();
    await answerQuestions(app._id, toLines(questions));
    await onSaved();
  });
  const open = draft.answers.filter((a) => !a.answer?.trim()).length;
  const warnings = [...(pkg.warnings ?? []), ...(pkg.resumeWarnings ?? [])];
  // What needs you comes first. Decided by what is saved, so a box never moves while you type in it.
  const all = draft.answers.map((_, i) => i);
  const isEmpty = (i) => !pkg.answers[i]?.answer?.trim();
  const waiting = locked ? [] : all.filter(isEmpty);
  const ready = locked ? all : all.filter((i) => !isEmpty(i));
  const answerBox = (i) => {
    const a = draft.answers[i];
    const empty = !a.answer?.trim();
    return (
      <Field key={a.question} label={a.question} hint={empty ? undefined : a.basedOn}>
        <textarea className={`${input} ${empty && !locked ? 'border-sun bg-sun-tint' : ''}`} rows={2} disabled={locked} placeholder={locked ? undefined : 'Write your answer'} value={a.answer ?? ''} onChange={(e) => edit((d) => { d.answers[i].answer = e.target.value; })} />
      </Field>
    );
  };

  return (
    <div className="space-y-6">
      {warnings.length > 0 && !locked && <Notice tone="todo" title="Please check"><ul className="list-disc pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
      <Section title={locked ? 'Answers' : waiting.length ? `${plural(waiting.length, 'question')} only you can answer` : 'Answers'} intro={locked ? undefined : waiting.length ? 'Your profile has no answer for these. Forms often ask them.' : 'All questions are answered.'}>
        {waiting.length > 0 && <div className="space-y-5">{waiting.map(answerBox)}</div>}
        {ready.length > 0 && (
          <details open={locked || undefined} className={`group ${waiting.length ? 'mt-6 border-t border-line pt-4' : ''}`}>
            <summary className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-pine">See the {plural(ready.length, 'answer')} already filled in<Icon name="down" size={16} className="transition-transform group-open:rotate-180" /></summary>
            <div className="mt-4 space-y-5">{ready.map(answerBox)}</div>
          </details>
        )}
        {!locked && (
          <details className="group mt-3">
            <summary className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-pine">Add a question from the form<Icon name="down" size={16} className="transition-transform group-open:rotate-180" /></summary>
            <div className="mt-3"><Field label="What does the form ask?" hint="One question on each line. The app answers what it can from your profile."><textarea className={input} rows={2} value={questions} onChange={(e) => setQuestions(e.target.value)} /></Field></div>
            <Button kind="secondary" className="mt-3" busy={busy === 'answers'} busyLabel="Adding…" disabled={!!busy || !questions.trim()} onClick={addQuestions}>Add questions</Button>
          </details>
        )}
      </Section>

      <Section title="Cover letter" intro={locked ? undefined : 'Read it and change what you like. It is written only from your profile.'}>
        <Field label="Your letter"><textarea className={input} rows={15} disabled={locked} value={draft.coverLetter ?? ''} onChange={(e) => edit((d) => { d.coverLetter = e.target.value; })} /></Field>
        {gaps.length > 0 && <div className="mt-4"><p className="mb-1.5 text-sm text-soft">The job also asks for these. They are not in your profile, so the letter does not mention them:</p><Chips items={gaps} tone="bg-rust-tint text-rust" /></div>}
        {!locked && newlyAdded.length > 0 && <p className="mt-4 text-sm text-soft">You added <b className="text-ink">{newlyAdded.join(', ')}</b> to your resume. The letter was written before that: press "Write it again" to use it there too.</p>}
      </Section>

      <Section title="Resume for this job">
        <TailoredFile appId={app._id} info={file} locked={locked} onChanged={async (info) => { setFile(info); if (!dirty) await onSaved(); }} />
        {!locked && file && !file.canMake && !file.exists && !hasTailoredText(draft.resume) && (
          <div className="mt-4"><Button kind="secondary" busy={busy === 'text'} busyLabel="Making it…" disabled={!!busy} onClick={() => run('text', async () => { if (dirty) await save(); await tailorResume(app._id); await onSaved(); })}>Make a plain-text version for this job</Button></div>
        )}
        {hasTailoredText(draft.resume) && <TailoredText draft={draft} locked={locked} company={app.company} edit={edit} />}
      </Section>

      <Section title="Short summary" intro="For forms that ask for a few lines about you.">
        <Field label="Your summary"><textarea className={input} rows={3} disabled={locked} value={draft.professionalSummary ?? ''} onChange={(e) => edit((d) => { d.professionalSummary = e.target.value; })} /></Field>
      </Section>

      {!locked && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-field bg-card px-4 py-3 shadow-float lg:bottom-4">
          <Button busy={busy === 'next'} busyLabel="Saving…" disabled={!!busy} onClick={() => run('next', async () => { if (dirty) await save(); await onNext(); })}>{dirty ? 'Save and check' : 'Next: check'}</Button>
          {dirty && <Button kind="secondary" busy={busy === 'save'} busyLabel="Saving…" disabled={!!busy} onClick={() => run('save', async () => { await save(); await onSaved(); })}>Save</Button>}
          <Button kind="quiet" busy={busy === 'generate'} busyLabel="Writing…" disabled={!!busy} onClick={again}>Write it again</Button>
          {error ? <p role="alert" className="text-rust">{error}</p> : <p className="text-sm text-soft">{[dirty && 'Not saved yet', open > 0 && `${plural(open, 'question')} left`].filter(Boolean).join(' · ')}</p>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ 2. check

function CheckStep({ app, review, locked, onBack, onApproved }) {
  const [resume, setResume] = useState(() => (review.resumeVersions.includes(app.resumeVersion) ? app.resumeVersion : review.resumeVersions[0]));
  const [checked, setChecked] = useState(false);
  const { busy, error, run } = useAction();
  const a = review.applicant;
  const contact = [['Name', a.fullName], ['Email', a.email], ['Phone', a.phone], ['Lives in', a.location], ['LinkedIn', a.links?.linkedin], ['GitHub', a.links?.github], ['Website', a.links?.portfolio], ['Right to work', a.workAuthorization]];
  const missing = contact.filter(([, v]) => !v).map(([k]) => k.toLowerCase());
  const approved = review.approved && app.status === 'Ready to Apply';

  return (
    <div className="space-y-6">
      {review.unanswered.length > 0 && (
        <Notice tone="todo" title={`${plural(review.unanswered.length, 'question')} still need${review.unanswered.length === 1 ? 's' : ''} your answer`} action={<Button kind="secondary" onClick={onBack}>Answer now</Button>}>
          <ul className="list-disc pl-5">{review.unanswered.map((q) => <li key={q}>{q}</li>)}</ul>
        </Notice>
      )}
      <Section title="Your details" action={<a href="#/profile" className={button.link}>Change</a>}>
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">{contact.filter(([, v]) => v).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-sm text-soft">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}</dl>
        {missing.length > 0 && <p className="mt-4 text-sm text-soft">Not in your profile: {missing.map((m) => ({ linkedin: 'LinkedIn', github: 'GitHub' })[m.toLowerCase()] ?? m).join(', ')}. Add them if the form asks.</p>}
      </Section>
      <Section title="Resume to send">
        <Field label="Version"><select className={input} value={resume} disabled={locked || approved} onChange={(e) => setResume(e.target.value)}>{review.resumeVersions.map((v) => <option key={v}>{v}</option>)}</select></Field>
      </Section>
      {review.coverLetter && <Section title="Cover letter"><p className="max-w-prose whitespace-pre-line leading-relaxed">{review.coverLetter}</p></Section>}
      {review.answers.length > 0 && (
        <Section title="Answers">
          <dl className="space-y-4">{review.answers.map((x) => <div key={x.question}><dt className="font-semibold">{x.question}</dt><dd className={`max-w-prose whitespace-pre-line ${x.answer ? '' : 'text-sun-ink'}`}>{x.answer || 'Not answered yet'}</dd></div>)}</dl>
        </Section>
      )}
      {approved ? <Notice tone="good" title={`Approved on ${fmtDate(app.approvedAt)}`} action={<Button onClick={onApproved}>Next: send</Button>}>If you change the letter or an answer, you approve it again.</Notice>
        : !locked && (
          <Section title="Is everything right?">
            <div className="space-y-4">
              <Check checked={checked} onChange={setChecked}>I read all of it, and it is true.</Check>
              <ErrorNote>{error}</ErrorNote>
              <Button disabled={!checked || review.unanswered.length > 0} busy={!!busy} busyLabel="Saving…" onClick={() => run('approve', async () => { await approveApplication(app._id, resume); await onApproved(); })}>Approve</Button>
              {review.unanswered.length > 0 && <p className="text-sm text-soft">Answer the open questions first.</p>}
            </div>
          </Section>
        )}
    </div>
  );
}

// ------------------------------------------------------------------ 3. send

function Send({ app, review, assist, onSaved }) {
  const { demo } = useAppInfo();
  const [report, setReport] = useState(null);
  const { busy, error, run } = useAction();
  const link = webLink(review.job.applyUrl);
  const a = review.applicant;

  if (SUBMITTED.includes(app.status)) return <Notice tone="good" title={`Sent${app.appliedAt ? ` on ${fmtDate(app.appliedAt)}` : ''}`}>{app.resumeVersion && <>With: {app.resumeVersion}. </>}Change the status below when you hear back.</Notice>;

  const sent = async () => {
    const yes = await confirmAction({ title: 'Did you send it?', body: 'Only say yes if you pressed Submit on the employer\'s own page. This app never sends anything.', yes: 'Yes, I sent it', no: 'Not yet' });
    if (yes) run('applied', async () => { await markApplied(app._id, app.resumeVersion); await onSaved(); });
  };
  const toCopy = [['Name', a.fullName], ['Email', a.email], ['Phone', a.phone], ['LinkedIn', a.links?.linkedin], ['GitHub', a.links?.github], ['Cover letter', review.coverLetter], ...review.answers.map((x) => [x.question, x.answer])].filter(([, v]) => v);

  return (
    <div className="space-y-6">
      <Section title="Send it yourself" intro="The app never presses Submit. You do that on the employer's page.">
        <ol className="space-y-6">
          <li>
            <h3 className="font-semibold">1. Open the form</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {link ? <a className={button.primary} href={link} {...external}>Open the form<Icon name="out" size={15} /></a>
                : <p className="text-soft">{demo ? 'This is a made-up job, so there is no real form. With a real job, its link is here.' : 'This job has no link. Look for it on the employer\'s website.'}</p>}
              {assist.supported && <Button kind="secondary" busy={busy === 'assist'} busyLabel="Opening a browser window…" disabled={!!busy} onClick={() => run('assist', async () => setReport(await startFormAssist(app._id)))}>Fill it in for me</Button>}
            </div>
            {assist.supported && <p className="mt-2 text-sm text-soft">"Fill it in for me" opens a separate browser window and types in your approved details. Check every field there before you submit.</p>}
            {report && (
              <div className="mt-3"><Notice tone={report.filled.length ? 'good' : 'todo'} title={report.filled.length ? `Filled in: ${report.filled.join(', ')}` : 'Nothing could be filled in'}>
                {report.notFilled.length > 0 && <p>Please fill in yourself: {report.notFilled.join(', ')}</p>}
                {report.notes.map((n) => <p key={n}>{n}</p>)}
              </Notice></div>
            )}
          </li>
          <li>
            <h3 className="font-semibold">2. Copy what you need</h3>
            <dl className="mt-2 divide-y divide-line rounded-xl border border-line">
              {toCopy.map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-4 px-4 py-2.5">
                  <div className="min-w-0"><dt className="text-sm text-soft">{k}</dt><dd className="line-clamp-2 break-words">{v}</dd></div>
                  <CopyButton text={v} what={k} />
                </div>
              ))}
            </dl>
            <p className="mt-2 text-sm text-soft">Resume to attach: {app.resumeVersion}</p>
          </li>
          <li>
            <h3 className="font-semibold">3. Tell the app when it is sent</h3>
            <div className="mt-2 space-y-3"><ErrorNote>{error}</ErrorNote><Button kind={link ? 'secondary' : 'primary'} icon="check" busy={busy === 'applied'} busyLabel="Saving…" disabled={!!busy} onClick={sent}>I sent it</Button></div>
          </li>
        </ol>
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ status and notes

const WHAT_NOW = {
  Applied: 'Waiting for a reply. Choose another one when you hear back.',
  Interview: 'Good luck! Use the notes for dates and names.',
  Rejected: 'It happens. Your next match may fit better.',
  'No Response': 'You can still change this if they write back.',
};

function Tracking({ app, onSaved }) {
  const [notes, setNotes] = useState(app.notes ?? '');
  const { busy, error, run } = useAction();
  const save = (patch) => run('track', async () => { await updateApplication(app._id, patch); await onSaved(); });
  const sent = SUBMITTED.includes(app.status);
  const options = (list) => list.map((v) => [v, STATUS[v].label]);
  return (
    <Section title={sent ? 'What happened next?' : 'Your notes'} intro={sent ? undefined : 'Only for you. The employer never sees them.'}>
      <div className="space-y-5">
        {sent && <Choices label="Status" options={options(SUBMITTED)} value={app.status} disabled={!!busy} onChange={(status) => save({ status })} hint={WHAT_NOW[app.status]} />}
        <Field label="Notes" hint={notes !== (app.notes ?? '') ? 'Click outside the box to save.' : app.notes ? 'Saved' : undefined}><textarea className={input} rows={2} value={notes} placeholder="For example: Asha from HR called, talk again on Monday" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (app.notes ?? '') && save({ notes })} /></Field>
        <ErrorNote>{error}</ErrorNote>
        <details className="group">
          <summary className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-pine">{sent ? 'History' : 'Status and history'}<Icon name="down" size={16} className="transition-transform group-open:rotate-180" /></summary>
          <div className="mt-3 space-y-4">
            {app.statusHistory?.length > 0 && <ol className="space-y-1.5">{app.statusHistory.map((h, i) => <li key={i} className="flex flex-wrap items-center gap-2"><StatusTag status={h.status} /><span className="text-sm text-soft">{fmtDate(h.at)}</span></li>)}</ol>}
            <Field label="Change the status by hand" hint="Usually not needed: the app does this when you approve or press &quot;I sent it&quot;." className="max-w-xs"><select className={input} value={app.status} disabled={!!busy} onChange={(e) => save({ status: e.target.value })}>{options(Object.keys(STATUS)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          </div>
        </details>
      </div>
    </Section>
  );
}

export default function ApplicationPage({ id }) {
  const [data, setData] = useState(null);
  const [step, setStep] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, review] = await Promise.all([getApplication(id), getReview(id)]);
      setData({ ...d, review });
      setError('');
      return { ...d, review };
    } catch (e) {
      setError(e.message);
      return null;
    }
  }, [id]);
  useEffect(() => {
    load().then((d) => d && setStep(SUBMITTED.includes(d.application.status) || d.review.approved ? 2 : 0));
  }, [load]);

  if (!data || step === null) return error ? <ErrorNote action={<a href="#/applications" className={button.secondary}>Back to applications</a>}>{error}</ErrorNote> : <Loading />;
  const { application: app, assist, review } = data;
  const locked = SUBMITTED.includes(app.status);
  const approved = review.approved && app.status === 'Ready to Apply';
  const done = locked ? 3 : approved ? 2 : app.package && !review.unanswered.length ? 1 : 0;
  const reached = locked || approved ? 2 : app.package ? 1 : 0;
  const shown = Math.min(step, reached);
  const go = async (n) => { await load(); setStep(n); window.scrollTo(0, 0); };

  return (
    <>
      <PageHeader back={['#/applications', 'Applications']} title={app.jobTitle}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{app.company}<StatusTag status={app.status} />{app.job?._id && <a className={button.link} href={`#/jobs/${app.job._id}`}>See the job</a>}</span>
      </PageHeader>
      {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
      <Stepper step={shown} reached={reached} done={done} onStep={(n) => (shown === 0 ? go(n) : setStep(n))} />
      {!locked && <p className="mb-6 max-w-2xl text-soft">{STEPS[shown][2]}</p>}
      {/* Step 1 stays in the page while hidden, so unsaved words are never lost by looking at another step. */}
      <div hidden={shown !== 0}><Write key={`${app.package?.version}-${app.package?.editedAt}-${app.package?.resumeGeneratedAt}`} app={app} locked={locked} onSaved={load} onNext={() => go(1)} /></div>
      {shown === 1 && <CheckStep key={app.updatedAt} app={app} review={review} locked={locked} onBack={() => setStep(0)} onApproved={() => go(2)} />}
      {shown === 2 && <Send app={app} review={review} assist={assist} onSaved={load} />}
      <div className="mt-6"><Tracking key={app.notes} app={app} onSaved={load} /></div>
    </>
  );
}
