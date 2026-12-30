import { useEffect, useState } from 'react';
import { getJob, rematchJob, setJobHidden, saveJobApplication, chooseOutreachJob } from '../services/api.js';
import { navigate } from '../hooks/useHashRoute.js';
import { useAction } from '../hooks/useAction.js';
import { button, Section } from '../components/form.jsx';
import { Button, ErrorNote, Loading, Notice, PageHeader, ScoreRing, ScoreText, StatusTag, WORK_MODE, ago, external, fmtDate, webLink } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import MatchBreakdown from '../components/MatchBreakdown.jsx';

function salaryText(s) {
  if (!s) return '';
  if (!s.min && !s.max) return s.text || '';
  return `${[s.min, s.max].filter(Boolean).map((n) => Number(n).toLocaleString()).join(' to ')} ${s.currency ?? ''}${s.period ? ` a ${s.period}` : ''}`.trim();
}
const ADVICE = {
  Apply: 'Worth applying: you cover most of what it asks for.',
  Review: 'Worth a closer look: check what is missing first.',
  Skip: 'Probably not for you: too much of it does not fit.',
};

/** The posting as paragraphs and lists instead of one block of text. */
function Description({ text }) {
  if (!text) return <p className="text-soft">This job came without a description.</p>;
  const blocks = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = line.match(/^[•●▪◦‣∙*·–—-]\s*(.+)$/);
    if (!line) continue;
    if (bullet) {
      if (blocks.at(-1)?.type !== 'list') blocks.push({ type: 'list', items: [] });
      blocks.at(-1).items.push(bullet[1]);
    } else blocks.push({ type: line.length <= 60 && !/[.!?,;]$/.test(line) ? 'head' : 'text', text: line });
  }
  return (
    <div className="max-w-prose space-y-3 break-words leading-relaxed">
      {blocks.map((b, i) => (b.type === 'list'
        ? <ul key={i} className="list-disc space-y-1 pl-5 marker:text-field">{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
        : <p key={i} className={b.type === 'head' ? 'pt-2 font-semibold' : ''}>{b.text}</p>))}
    </div>
  );
}

export default function JobDetailsPage({ id }) {
  const [job, setJob] = useState(null);
  const [loadError, setLoadError] = useState('');
  const { busy, error, run } = useAction();
  useEffect(() => { getJob(id).then(setJob).catch((e) => setLoadError(e.message)); }, [id]);

  if (!job) return loadError ? <ErrorNote action={<a href="#/find" className={button.secondary}>Back to jobs</a>}>{loadError}</ErrorNote> : <Loading />;
  const app = job.application;
  const m = job.match;
  const link = webLink(job.url);
  const facts = [
    ['Company', job.company], ['Place', job.location], ['Work mode', WORK_MODE[job.workMode]], ['Experience', job.experience?.text],
    ['Pay', salaryText(job.salary)], ['Type', job.jobType], ['Posted', fmtDate(job.postedAt)], ['Found through', job.sourceLabel ?? job.source],
  ].filter(([, v]) => v);

  const prepare = () => run('prepare', async () => navigate(`/applications/${app?._id ?? (await saveJobApplication(job._id)).application._id}`));
  const save = () => run('save', async () => { const { application } = await saveJobApplication(job._id); setJob({ ...job, application }); });
  const reachOut = () => run('people', async () => { await chooseOutreachJob(job._id); navigate('/outreach'); });
  const rescore = () => run('score', async () => setJob({ ...(await rematchJob(job._id)), application: app }));
  const hide = () => run('hide', async () => { const j = await setJobHidden(job._id, job.status !== 'hidden'); setJob({ ...job, status: j.status }); });

  return (
    <>
      <PageHeader back={['#/find', 'Jobs']} title={job.title}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{[job.company, job.location].filter(Boolean).join(' · ')}{job.postedAt && ` · posted ${ago(job.postedAt)}`}<StatusTag status={app?.status} /></span>
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-5 rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
        <ScoreRing match={m} size={88} />
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-lg"><ScoreText match={m} /></p>
          <p>{m?.status === 'scored' ? ADVICE[m.recommendation] : m?.status === 'filtered' ? `${m.explanation}.` : 'Score it to see how well it fits you.'}</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 md:w-auto">
          <Button busy={busy === 'prepare'} busyLabel="Opening…" disabled={!!busy} onClick={prepare}>{app ? 'Open application' : 'Prepare application'}</Button>
          {!app && <Button kind="secondary" busy={busy === 'save'} busyLabel="Saving…" disabled={!!busy} onClick={save}>Save for later</Button>}
          <Button kind="secondary" busy={busy === 'people'} busyLabel="Opening…" disabled={!!busy} onClick={reachOut}>Write to people there</Button>
          {link && <a className={button.secondary} href={link} {...external}>Original posting<Icon name="out" size={15} /></a>}
        </div>
      </div>

      <div className="mb-6 space-y-3 empty:hidden">
        <ErrorNote>{error}</ErrorNote>
        {job.status === 'hidden' && <Notice title="This job is hidden" action={<Button kind="secondary" busy={busy === 'hide'} onClick={hide}>Show it again</Button>}>It is left out of your lists.</Notice>}
        {m?.stale && <Notice tone="todo" title="This score is old" action={<Button kind="secondary" busy={busy === 'score'} busyLabel="Scoring…" onClick={rescore}>Update score</Button>}>Your profile changed after this job was scored.</Notice>}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <Section title="Why this score"><MatchBreakdown match={m} /></Section>
          <Section title="About the job"><Description text={job.description} /></Section>
        </div>
        <div className="space-y-6">
          <Section title="At a glance">
            <dl className="space-y-3">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}</dl>
          </Section>
          <div className="flex flex-wrap gap-2">
            {!m?.stale && <Button kind="quiet" busy={busy === 'score'} busyLabel="Scoring…" disabled={!!busy} onClick={rescore}>{m?.status === 'scored' ? 'Score again' : 'Score this job'}</Button>}
            {job.status !== 'hidden' && <Button kind="quiet" busy={busy === 'hide'} disabled={!!busy} onClick={hide}>Hide this job</Button>}
          </div>
        </div>
      </div>
    </>
  );
}
