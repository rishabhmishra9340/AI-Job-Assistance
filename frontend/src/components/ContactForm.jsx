import { useState } from 'react';
import { useAction } from '../hooks/useAction.js';
import { Choices, Field, input } from './form.jsx';
import { Button, CopyButton, ErrorNote } from './ui.jsx';

export const KINDS = [['recruiter', 'Recruiter or HR'], ['manager', 'Hiring manager'], ['employee', 'Works in the team']];

/** What to type into LinkedIn's own search. The app does not open or read LinkedIn's pages. */
function WhereToLook({ job }) {
  const terms = [`${job.company} recruiter`, `${job.company} engineering manager`, `${job.company} ${job.title}`];
  return (
    <div className="rounded-xl bg-page p-4 text-sm">
      <p className="font-semibold">Where to find people</p>
      <p className="mt-0.5 text-soft">Search LinkedIn yourself with these words, then type what you find here. Also look at the company's own team or contact page.</p>
      <ul className="mt-2 space-y-1.5">{terms.map((t) => <li key={t} className="flex items-center gap-2"><CopyButton text={t} what={`"${t}"`} /><span className="min-w-0 break-words">{t}</span></li>)}</ul>
    </div>
  );
}

/** Adds a person, or changes one. `save(values)` stores them. */
export default function ContactForm({ job, person, save, onClose }) {
  const [v, setV] = useState({ name: person?.name ?? '', role: person?.role ?? '', kind: person?.kind ?? 'recruiter', email: person?.email ?? '', link: person?.link ?? '' });
  const { busy, error, run } = useAction();
  const field = (key, props) => <input className={input} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} {...props} />;
  const submit = (e) => { e.preventDefault(); run('save', () => save(v)); };
  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-line p-4" aria-label={person ? 'Change person' : 'Add a person'}>
      {!person && <WhereToLook job={job} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">{field('name', { maxLength: 100, autoFocus: true })}</Field>
        <Field label="Job title (optional)">{field('role', { maxLength: 150, placeholder: 'Talent Partner' })}</Field>
        <Field label="Email (if you know it)" hint="Leave it empty to get a short LinkedIn note instead.">{field('email', { type: 'email', maxLength: 200 })}</Field>
        <Field label="Link to their profile (optional)">{field('link', { type: 'url', maxLength: 500, placeholder: 'https://' })}</Field>
      </div>
      <Choices label="Who are they?" options={KINDS} value={v.kind} onChange={(kind) => setV({ ...v, kind })} hint="The message asks each of them for something different." />
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={!!busy} busyLabel="Saving…">{person ? 'Save person' : 'Add person'}</Button>
        <Button kind="quiet" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
