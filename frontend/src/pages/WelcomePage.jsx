import { useState } from 'react';
import { startDemo, signIn } from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { Brand, SignOut } from '../layouts/AppLayout.jsx';
import ResumeUpload from '../components/ResumeUpload.jsx';
import { input, Field, button } from '../components/form.jsx';
import Icon from '../components/Icon.jsx';
import { Button, ErrorNote, Notice, ScoreRing, Chips } from '../components/ui.jsx';

const STEPS = [
  ['Start with a resume', 'Skills, jobs and projects are read from it. You check them and fix anything that is wrong.'],
  ['See which jobs fit', 'Every job gets a score out of 100, with the reasons: what matches, and what is missing.'],
  ['Prepare, then send it yourself', 'A cover letter and answers are drafted from real facts. You edit, approve and press Submit.'],
];

/** An example of what the app gives you. Decorative, so it is hidden from screen readers. */
function Example() {
  return (
    <div aria-hidden="true" className="rounded-2xl border border-line bg-card p-5 shadow-float sm:p-6">
      <div className="flex items-center gap-4">
        <ScoreRing match={{ status: 'scored', score: 93, category: 'Excellent' }} size={76} />
        <div>
          <p className="text-lg font-bold">Full Stack Developer</p>
          <p className="text-soft">Lanternfish · Remote</p>
          <p className="mt-0.5 text-sm font-semibold text-leaf">Great match</p>
        </div>
      </div>
      <dl className="mt-5 space-y-3 border-t border-line pt-4 text-sm">
        <div><dt className="mb-1.5 font-semibold">You have</dt><dd><Chips items={['React', 'TypeScript', 'Node.js', 'PostgreSQL']} tone="bg-leaf-tint text-leaf" /></dd></div>
        <div><dt className="mb-1.5 font-semibold">Not in your resume</dt><dd><Chips items={['Kafka']} tone="bg-rust-tint text-rust" /></dd></div>
      </dl>
    </div>
  );
}

/** For the people who have an account here: the owner and friends. */
function SignIn({ onSignedIn, onCancel }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e) => { e.preventDefault(); if (!busy) run('sign-in', async () => { await signIn(username, password); onSignedIn(); }); };
  return (
    <form onSubmit={submit} className="arrive mx-auto mt-12 max-w-sm rounded-2xl border border-line bg-card p-6 shadow-card">
      <h1 className="text-xl font-bold">Sign in</h1>
      <p className="mb-4 mt-1 text-soft">For people who were given an account. Everyone else can use the demo.</p>
      <Field label="Username" className="mb-3">
        <input className={input} type="text" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} />
      </Field>
      <label htmlFor="password" className="mb-1 block text-sm font-semibold">Password</label>
      <div className="relative">
        <input id="password" className={`${input} pr-12`} type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="button" aria-label={shown ? 'Hide password' : 'Show password'} title={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-soft hover:text-ink"><Icon name={shown ? 'eyeOff' : 'eye'} size={20} /></button>
      </div>
      <div className="mt-3 empty:hidden"><ErrorNote>{error}</ErrorNote></div>
      <div className="mt-4 flex gap-2">
        <Button type="submit" busy={!!busy} busyLabel="Signing in…">Sign in</Button>
        <Button kind="quiet" onClick={onCancel}>Back to the demo</Button>
      </div>
    </form>
  );
}

/** First screen: starts the public demo, or asks for your resume (your own copy, or a new account on the site). */
export default function WelcomePage({ demo, ended, account, onStarted, onSignedIn, onLeft, onProfile }) {
  const [signing, setSigning] = useState(ended === 'owner');
  const { busy, error, run } = useAction();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="flex min-h-11 items-center justify-between">
        <Brand />
        {account && <div className="flex min-w-0 items-center gap-1"><p className="min-w-0 truncate text-sm text-soft"><span className="max-sm:sr-only">Signed in as </span><b>{account}</b></p><SignOut onLeft={onLeft} /></div>}
        {demo?.canSignIn && !signing && <button type="button" className={button.quiet} onClick={() => setSigning(true)}>Sign in</button>}
      </header>
      {signing ? (
        <main className="pb-16">
          {ended === 'owner' && <div className="mx-auto mt-8 max-w-sm"><Notice title="Please sign in again">You were signed out on this device.</Notice></div>}
          <SignIn onSignedIn={onSignedIn} onCancel={() => setSigning(false)} />
        </main>
      ) : (
      <main className="pb-16">
        <div className="grid items-center gap-10 py-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-16">
          <div>
            <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">{account ? `Welcome, ${account}. Start with your resume.` : 'Know which jobs fit you, and why.'}</h1>
            <p className="mt-5 max-w-xl text-lg text-soft">
              Job Assistant compares jobs with your resume, explains every score, and drafts an honest application for the ones you like. You always send it yourself.
            </p>
            {demo ? (
              <div className="mt-7 max-w-xl space-y-4">
                {ended === 'demo' && !error && <Notice title="Your demo has ended">Its data was deleted. You can start a fresh one.</Notice>}
                <ErrorNote>{error}</ErrorNote>
                <Button busy={!!busy} busyLabel="Preparing your copy…" className="px-6 text-base" onClick={() => run('start', async () => onStarted(await startDemo()))}>Try the demo</Button>
                <p className="text-sm text-soft">
                  No sign-up. You get your own copy with a made-up person and made-up jobs, deleted after {demo.minutes} minutes. It uses one cookie, only to know which copy is yours.
                </p>
              </div>
            ) : null}
          </div>
          {demo ? <Example /> : <ResumeUpload onUploaded={onProfile} />}
        </div>
        <section aria-labelledby="how">
          <h2 id="how" className="text-xl font-bold">How it works</h2>
          <ol className="mt-4 grid gap-6 border-t border-line pt-6 md:grid-cols-3 md:gap-8">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-pine text-sm font-bold text-white">{i + 1}</span>
                <h3 className="mt-3 font-bold">{title}</h3>
                <p className="mt-1 text-soft">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      )}
    </div>
  );
}
