import { useRef, useState } from 'react';
import { markContactSent, removeContact, undoContactSent, updateContact } from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { button, Field, input } from './form.jsx';
import { Button, CopyButton, ErrorNote, Tag, confirmAction, external, webLink } from './ui.jsx';
import ContactForm, { KINDS } from './ContactForm.jsx';
import Icon from './Icon.jsx';

export const showDay = (day) => new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const gmailNew = (to, subject, body) => `https://mail.google.com/mail/?${new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body })}`;
const gmailSent = (to) => `https://mail.google.com/mail/#search/${encodeURIComponent(`in:sent to:${to}`)}`;

/** The next message: check it, change it, open it in Gmail (or copy it), and say that you sent it. */
function Message({ person, onSent, onRewrite }) {
  const { next, email } = person;
  const step = person.sends.length;
  const [subject, setSubject] = useState(next.subject);
  const [message, setMessage] = useState(next.message);
  const kept = useRef({ subject: next.subject, message: next.message });
  const saving = useRef(Promise.resolve());
  const { busy, error, run, setError } = useAction();

  // Your wording is kept when you leave the box.
  const keep = () => {
    if (kept.current.subject === subject && kept.current.message === message) return;
    kept.current = { subject, message };
    saving.current = saving.current.then(() => updateContact(person._id, { draft: { subject, message } })).catch((e) => setError(e.message));
  };
  const sent = () => run('sent', async () => {
    await saving.current; // never let an earlier save arrive after this
    await markContactSent(person._id, { step, subject, message });
    await onSent();
  });
  const rewrite = () => run('rewrite', async () => { await saving.current; await updateContact(person._id, { draft: null }); await onRewrite(); });

  return (
    <div className="space-y-3">
      {email && step === 0 && <Field label="Subject"><input className={input} maxLength={300} value={subject} onChange={(e) => setSubject(e.target.value)} onBlur={keep} /></Field>}
      <Field label={step ? `Follow-up ${step}` : email ? 'Message' : 'LinkedIn note'} hint={email ? 'Add one line about why this company. It makes a reply more likely.' : `${message.length} characters. LinkedIn allows 200 in a note with a free account.`}>
        <textarea className={input} rows={email ? 12 : 4} maxLength={3000} value={message} onChange={(e) => setMessage(e.target.value)} onBlur={keep} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {email && step === 0 && <a className={button.primary} href={gmailNew(email, subject, message)} {...external}>Open in Gmail<Icon name="out" size={15} /></a>}
        {email && step > 0 && <a className={button.primary} href={gmailSent(email)} {...external}>Find my email in Gmail<Icon name="out" size={15} /></a>}
        {!email && <a className={button.primary} href={webLink(person.link) ?? 'https://www.linkedin.com/'} {...external}>{webLink(person.link) ? 'Open their profile' : 'Open LinkedIn'}<Icon name="out" size={15} /></a>}
        <Button kind="secondary" busy={busy === 'sent'} busyLabel="Saving…" disabled={!!busy || !message.trim()} onClick={sent}>I sent it</Button>
        <CopyButton text={message} what="message" />
        <Button kind="quiet" busy={busy === 'rewrite'} disabled={!!busy} onClick={rewrite}>Start again</Button>
      </div>
      <p className="text-sm text-soft">
        {!email ? 'Copy the note, paste it there, and send it yourself.'
          : step ? 'Copy the message, open your earlier email, press Reply and paste it. That keeps it in one conversation.'
            : 'Gmail opens with everything filled in. Attach your resume if you want to, check it, and press Send.'}
      </p>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function State({ person, day }) {
  const { status, sends, nextOn } = person;
  if (status === 'replied') return <Tag tone="bg-leaf-tint text-leaf">Replied</Tag>;
  if (status === 'stopped') return <Tag>Stopped</Tag>;
  if (!sends.length) return <Tag tone="bg-sun-tint text-sun-ink">Not sent yet</Tag>;
  if (!nextOn) return <Tag>All messages sent</Tag>;
  return nextOn <= day ? <Tag tone="bg-sun-tint text-sun-ink">Follow up now</Tag> : <Tag tone="bg-sky-tint text-sky">Follow up {showDay(nextOn)}</Tag>;
}

export default function ContactCard({ person, day, followUps, showJob, startOpen = false, reload }) {
  const [open, setOpen] = useState(startOpen);
  const [editing, setEditing] = useState(false);
  const [round, setRound] = useState(0); // a new round shows the freshly written message
  const { busy, error, run } = useAction();
  const { status, sends } = person;
  const who = person.name || person.email;
  const act = (name, fn) => run(name, async () => { await fn(); await reload(); });
  const canWrite = status === 'open' && person.next && sends.length <= followUps;
  const about = [person.role || KINDS.find(([k]) => k === person.kind)?.[1], person.name && person.email, showJob && `${person.jobTitle} at ${person.company}`].filter(Boolean).join(' · ');

  async function remove() {
    if (await confirmAction({ title: `Remove ${who}?`, body: 'The messages you wrote to them are deleted here too.', yes: 'Remove', danger: true })) act('remove', () => removeContact(person._id));
  }
  if (editing) return <li className="py-4"><ContactForm person={person} onClose={() => setEditing(false)} save={async (v) => { await updateContact(person._id, v); await reload(); setEditing(false); }} /></li>;

  return (
    <li className="py-4" aria-label={who}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-52">
          <p className="break-words font-semibold">{who}</p>
          <p className="break-words text-sm text-soft">{about}</p>
          {sends.length > 0 && <p className="text-sm text-soft">Sent {sends.map((s) => showDay(s.on)).join(', ')}</p>}
        </div>
        <State person={person} day={day} />
        {canWrite && <Button kind="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close message' : 'See message'}</Button>}
      </div>
      {person.alsoWrittenFor.length > 0 && status === 'open' && <p className="mt-2 text-sm font-medium text-sun-ink">You already wrote to this address about: {person.alsoWrittenFor.join(', ')}.</p>}
      {canWrite && open && <div className="mt-3"><Message key={`${sends.length}-${person.kind}-${person.name}-${person.email}-${round}`} person={person} onSent={async () => { await reload(); setOpen(false); }} onRewrite={async () => { await reload(); setRound((n) => n + 1); }} /></div>}
      <div className="mt-2 flex flex-wrap gap-1">
        {status === 'open' && sends.length > 0 && <Button kind="secondary" busy={busy === 'replied'} disabled={!!busy} onClick={() => act('replied', () => updateContact(person._id, { status: 'replied' }))}>They replied</Button>}
        {status === 'open' && sends.length > 0 && <Button kind="quiet" disabled={!!busy} onClick={() => act('stop', () => updateContact(person._id, { status: 'stopped' }))}>Stop writing</Button>}
        {status === 'open' && sends.length > 0 && <Button kind="quiet" disabled={!!busy} onClick={() => act('undo', () => undoContactSent(person._id))}>Undo last "sent"</Button>}
        {status !== 'open' && <Button kind="quiet" disabled={!!busy} onClick={() => act('open', () => updateContact(person._id, { status: 'open' }))}>Move back</Button>}
        {status === 'open' && <Button kind="quiet" disabled={!!busy} onClick={() => setEditing(true)}>Change<span className="sr-only"> {who}</span></Button>}
        <Button kind="quiet" disabled={!!busy} onClick={remove}>Remove<span className="sr-only"> {who}</span></Button>
      </div>
      {error && <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>}
    </li>
  );
}
