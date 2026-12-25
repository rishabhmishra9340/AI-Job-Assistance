import { useState } from 'react';
import { importJobUrl, importJobText } from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { input, button, Field } from './form.jsx';
import { Button, ErrorNote, Notice, scoreLabel } from './ui.jsx';

/** Adds one job from its text or its link, and scores it. */
export default function ImportJob({ onImported }) {
  const { demo } = useAppInfo();
  const [mode, setMode] = useState('text');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const { busy, error, run, setError } = useAction();

  const submit = (e) => {
    e.preventDefault();
    setResult(null);
    run('add', async () => {
      setResult(mode === 'url' ? await importJobUrl(url) : await importJobText(text, url || undefined));
      setUrl('');
      setText('');
      onImported();
    });
  };
  const pick = (m) => { setMode(m); setError(''); setResult(null); };
  const job = result?.job;

  return (
    <form onSubmit={submit} className="space-y-4">
      {!demo && (
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
          <legend className="mb-1.5 text-sm font-semibold">What do you have?</legend>
          {[['text', 'The text of the job'], ['url', 'A link to the job']].map(([m, label]) => (
            <label key={m} className="flex min-h-9 items-center gap-2"><input type="radio" name="add-mode" className="size-5 accent-pine" checked={mode === m} onChange={() => pick(m)} />{label}</label>
          ))}
        </fieldset>
      )}
      {mode === 'text' && (
        <Field label="Job text" hint="Copy the whole posting. Put the job title on the first line.">
          <textarea className={input} rows={8} required minLength={100} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={'Full Stack Developer at Example Company\nLocation: Pune\nRequirements: 3+ years with React and Node.js…'} />
        </Field>
      )}
      <Field label={mode === 'url' ? 'Job link' : 'Link to the job (optional)'} hint={mode === 'url' ? 'Works for most company career pages. For LinkedIn, Naukri and Indeed, use the job text.' : undefined}>
        <input className={input} type="url" required={mode === 'url'} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      {job && (
        <Notice tone={result.matchError ? 'todo' : 'good'} title={result.duplicate ? 'You already have this job' : 'Job added'} action={<a className={button.secondary} href={`#/jobs/${job._id}`}>Open job</a>}>
          {job.title}{result.matchError ? `: could not be scored (${result.matchError})` : job.match?.score != null && `: ${scoreLabel(job.match)}, ${job.match.score} out of 100`}
        </Notice>
      )}
      <Button type="submit" busy={!!busy} busyLabel="Reading the job…">Add and score</Button>
    </form>
  );
}
