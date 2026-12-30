import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Button, confirmAction } from '../components/ui.jsx';
import { leaveDemo, signOut } from '../services/api.js';

const NAV = [
  ['/', 'Home', 'home', 'What to do next'],
  ['/find', 'Jobs', 'search', 'Find jobs that fit you'],
  ['/queue', 'Apply list', 'send', 'Send several in one go'],
  ['/outreach', 'Outreach', 'chat', 'Write to people there'],
  ['/applications', 'Applications', 'list', 'Track saved and sent'],
  ['/profile', 'My profile', 'user', 'Your resume and skills'],
  ['/settings', 'Settings', 'gear', 'What job you want'],
];
const isActive = (href, path) => {
  if (href === '/') return path === '/';
  if (href === '/find') return path.startsWith('/find') || path.startsWith('/jobs');
  return path.startsWith(href);
};

export function Brand({ href = '#/' }) {
  return (
    <a href={href} className="inline-flex items-center gap-2.5 font-bold tracking-tight">
      <img src="/icon.svg" alt="" width="30" height="30" />
      Job Assistant
    </a>
  );
}

function DemoBar({ expiresAt, onLeft }) {
  const [left, setLeft] = useState(() => new Date(expiresAt) - Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setLeft(new Date(expiresAt) - Date.now()), 10_000);
    return () => clearInterval(t);
  }, [expiresAt]);
  useEffect(() => { if (left <= 0) window.dispatchEvent(new Event('demo-ended')); }, [left]);

  async function leave() {
    if (!(await confirmAction({ title: 'Leave the demo?', body: 'Your copy of the sample data is deleted. You can start a fresh one any time.', yes: 'Leave and delete' }))) return;
    setBusy(true);
    await leaveDemo().catch(() => {}); // it is deleted within the hour anyway
    onLeft();
  }
  return (
    <section aria-label="About this demo" className="bg-sun-tint text-sun-ink">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4 py-1 text-sm lg:px-8">
        <p className="py-1.5"><b>Demo.</b> The person and jobs are made up. Change anything: only you see it, and it is deleted in {Math.max(1, Math.ceil(left / 60_000))} min.</p>
        <button type="button" className="min-h-9 font-semibold underline underline-offset-4" disabled={busy} onClick={leave}>Leave demo</button>
      </div>
    </section>
  );
}

export function SignOut({ onLeft, className = '' }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function leave() {
    setBusy(true);
    setFailed(false);
    // Only say "signed out" when it really happened: this may be somebody else's computer.
    try { await signOut(); } catch { setBusy(false); setFailed(true); return; }
    onLeft();
  }
  return <Button kind="quiet" className={className} busy={busy} busyLabel="Signing out…" onClick={leave}>{failed ? 'Not signed out. Try again' : 'Sign out'}</Button>;
}

export default function AppLayout({ path, children, demo, onLeft }) {
  const main = useRef(null);
  const first = useRef(true);
  // After moving to another page, keyboard and screen-reader users continue at its start.
  useEffect(() => {
    if (first.current) first.current = false;
    else main.current?.focus({ preventScroll: true });
  }, [path]);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}
        className="sr-only z-50 rounded-lg bg-pine px-4 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to the page</a>
      {demo?.active && <DemoBar expiresAt={demo.expiresAt} onLeft={onLeft} />}
      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <aside className="hidden w-60 shrink-0 border-r border-line lg:block">
          <div className="sticky top-0 px-4 py-6">
            <div className="px-3"><Brand /></div>
            <nav aria-label="Main" className="mt-7 space-y-1">
              {NAV.map(([href, label, icon, about]) => {
                const active = isActive(href, path);
                return (
                  <a key={href} href={`#${href}`} aria-current={active ? 'page' : undefined} aria-describedby={`about-${icon}`}
                    className={`flex min-h-13 items-center gap-3 rounded-lg px-3 py-1.5 font-semibold ${active ? 'bg-pine text-white' : 'text-soft hover:bg-ink/5 hover:text-ink'}`}>
                    <Icon name={icon} size={19} />
                    <span className="min-w-0 leading-tight">{label}<span id={`about-${icon}`} aria-hidden="true" className={`mt-0.5 block text-[13px] font-normal ${active ? 'text-white/85' : 'text-soft'}`}>{about}</span></span>
                  </a>
                );
              })}
            </nav>
            {demo?.owner && <div className="mt-6">{demo.account && <p className="break-words px-3 text-sm text-soft">Signed in as <b>{demo.account}</b></p>}<SignOut onLeft={onLeft} /></div>}
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-line px-4 py-2 lg:hidden">
            <Brand />
            {demo?.owner && <SignOut onLeft={onLeft} className="ml-auto" />}
            <div className="flex">
              {NAV.slice(5).map(([href, label, icon]) => (
                <a key={href} href={`#${href}`} aria-label={label} aria-current={isActive(href, path) ? 'page' : undefined} className={`grid size-11 place-items-center rounded-lg hover:bg-ink/5 ${isActive(href, path) ? 'text-pine' : 'text-soft'}`}><Icon name={icon} size={20} /></a>
              ))}
            </div>
          </header>
          <main ref={main} id="main" tabIndex={-1} className="flex-1 px-4 pb-28 pt-6 outline-none lg:px-8 lg:pb-12 lg:pt-8">{children}</main>
        </div>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV.slice(0, 5).map(([href, label, icon]) => {
            const active = isActive(href, path);
            return (
              <a key={href} href={`#${href}`} aria-current={active ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${active ? 'text-pine' : 'text-soft'}`}>
                <Icon name={icon} size={21} />{label}
              </a>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

