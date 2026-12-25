import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { button } from './form.jsx';

// ---------------------------------------------------------------- words and colours for scores and statuses

const SCORE = {
  Excellent: { label: 'Great match', color: 'var(--color-leaf)', text: 'text-leaf' },
  Good: { label: 'Good match', color: 'var(--color-pine)', text: 'text-pine' },
  Average: { label: 'Fair match', color: 'var(--color-sun)', text: 'text-sun-ink' },
  Poor: { label: 'Weak match', color: 'var(--color-rust)', text: 'text-rust' },
};
const NO_SCORE = { error: 'Could not score', filtered: 'Not a fit' };
export const scoreLabel = (match) => SCORE[match?.category]?.label ?? NO_SCORE[match?.status] ?? 'Not scored yet';

export const STATUS = {
  Saved: { label: 'Saved', tone: 'bg-sun-tint text-sun-ink' },
  'Ready to Apply': { label: 'Ready to send', tone: 'bg-pine-tint text-pine-dark' },
  Applied: { label: 'Applied', tone: 'bg-sky-tint text-sky' },
  Interview: { label: 'Interview', tone: 'bg-leaf-tint text-leaf' },
  Rejected: { label: 'Not selected', tone: 'bg-rust-tint text-rust' },
  'No Response': { label: 'No reply', tone: 'bg-page text-soft' },
};
export const APPLICATION_STATUSES = Object.keys(STATUS);
export const SUBMITTED = ['Applied', 'Interview', 'Rejected', 'No Response'];
export const statusLabel = (s) => STATUS[s]?.label ?? s;

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export function ago(d) {
  if (!d) return '';
  const days = Math.floor((Date.now() - new Date(d)) / 864e5);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  return days < 45 ? `${days} days ago` : fmtDate(d);
}
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const WORK_MODE = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On\u2011site' };

/** Only real web links may be clicked: job text comes from other websites. */
export const webLink = (url) => (/^https?:\/\//i.test(url ?? '') ? url : null);
export const external = { target: '_blank', rel: 'noopener noreferrer' };

// ---------------------------------------------------------------- small pieces

/** The score as a ring: how full it is and the number say the same thing. */
export function ScoreRing({ match, size = 56 }) {
  const scored = match?.status === 'scored';
  const r = 24;
  const length = 2 * Math.PI * r;
  const style = SCORE[match?.category];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={scored ? `${match.score} out of 100, ${style.label}` : scoreLabel(match)}>
      <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true">
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--color-line)" strokeWidth="5" strokeDasharray={scored ? undefined : '3 5'} />
        {scored && (
          <circle cx="28" cy="28" r={r} fill="none" stroke={style.color} strokeWidth="5" strokeLinecap="round" transform="rotate(-90 28 28)"
            strokeDasharray={`${(match.score / 100) * length} ${length}`} />
        )}
      </svg>
      <span className="absolute inset-0 grid place-items-center font-semibold tabular-nums" style={{ fontSize: size * 0.3 }} aria-hidden="true">{scored ? match.score : '–'}</span>
    </div>
  );
}

export function ScoreText({ match }) {
  return <span className={`text-sm font-semibold ${SCORE[match?.category]?.text ?? 'text-soft'}`}>{scoreLabel(match)}</span>;
}

export function Tag({ tone = 'bg-page text-soft', children }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{children}</span>;
}

export const StatusTag = ({ status }) => (status ? <Tag tone={STATUS[status]?.tone}>{statusLabel(status)}</Tag> : null);

export function Chips({ items, tone = 'bg-page text-ink', empty = 'None' }) {
  if (!items?.length) return <span className="text-sm text-soft">{empty}</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((s) => <li key={s} className={`rounded-md px-2 py-0.5 text-sm ${tone}`}>{s}</li>)}
    </ul>
  );
}

const NOTICE = {
  info: ['info', 'bg-sky-tint text-sky'],
  good: ['check', 'bg-leaf-tint text-leaf'],
  todo: ['alert', 'bg-sun-tint text-sun-ink'],
  bad: ['alert', 'bg-rust-tint text-rust'],
};
/** A message in the page. Errors are announced at once, the others when the reader is free. */
export function Notice({ tone = 'info', title, children, action }) {
  const [icon, style] = NOTICE[tone];
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={`arrive flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3 text-sm ${style}`}>
      <div className="flex min-w-0 flex-1 basis-64 gap-2.5">
        <Icon name={icon} className="mt-0.5" />
        <div className="min-w-0">
          {title && <p className="font-semibold">{title}</p>}
          <div className={title ? 'text-ink' : ''}>{children}</div>
        </div>
      </div>
      {action}
    </div>
  );
}
export const ErrorNote = ({ children, action }) => (children ? <Notice tone="bad" action={action}>{children}</Notice> : null);

export function Loading({ label = 'Loading…' }) {
  return <p role="status" className="flex items-center gap-2 py-10 text-soft"><Icon name="spinner" />{label}</p>;
}

/** A page part that has nothing to show yet: says why, and what to do about it. */
export function Empty({ icon = 'info', title, children, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-field/60 px-6 py-10 text-center">
      <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-pine-tint text-pine"><Icon name={icon} size={20} /></span>
      <p className="font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-soft">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, children, actions, back }) {
  return (
    <header className="mb-6">
      {back && <a href={back[0]} className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-soft hover:text-ink"><Icon name="left" size={16} />{back[1]}</a>}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          {children && <div className="mt-1 max-w-2xl text-soft">{children}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** A button that shows it is working. `busy` is this button's own state; `disabled` can come from others. */
export function Button({ kind = 'primary', busy, busyLabel, icon, disabled, children, className = '', ...rest }) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={`${button[kind]} ${className}`}>
      {busy ? <Icon name="spinner" size={16} /> : icon && <Icon name={icon} size={16} />}
      {busy ? busyLabel ?? children : children}
    </button>
  );
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // the browser said no (e.g. permission); the text can still be selected by hand
  }
}
export function CopyButton({ text, what = 'text' }) {
  const [state, setState] = useState('');
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!text) return null;
  return (
    <button type="button" className="shrink-0 rounded-md border border-field px-2 py-0.5 text-xs font-semibold text-soft hover:bg-page hover:text-ink" aria-label={`Copy ${what}`}
      onClick={async () => {
        setState((await copyText(text)) ? 'Copied' : 'Select it by hand');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setState(''), 1800);
      }}>
      <span aria-live="polite">{state || 'Copy'}</span>
    </button>
  );
}

// ---------------------------------------------------------------- questions ("Remove this?")

let ask = null;
/** Shows a question over the page. Resolves to true or false. */
export const confirmAction = (question) => new Promise((resolve) => (ask ? ask({ ...question, resolve }) : resolve(false)));

export function ConfirmDialog() {
  const ref = useRef(null);
  const [q, setQ] = useState(null);
  useEffect(() => {
    ask = setQ;
    return () => { ask = null; };
  }, []);
  useEffect(() => { if (q && !ref.current.open) ref.current.showModal(); }, [q]);
  const answer = (yes) => {
    ref.current.close();
    q?.resolve(yes);
    setQ(null);
  };
  return (
    <dialog ref={ref} aria-labelledby="confirm-title" className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-card p-6 text-ink shadow-float"
      onCancel={(e) => { e.preventDefault(); answer(false); }}>
      {q && (
        <>
          <h2 id="confirm-title" className="text-lg font-bold">{q.title}</h2>
          <p className="mt-2 text-soft">{q.body}</p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button kind="secondary" onClick={() => answer(false)}>{q.no ?? 'Cancel'}</Button>
            <Button kind={q.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{q.yes}</Button>
          </div>
        </>
      )}
    </dialog>
  );
}
