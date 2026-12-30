import { useCallback, useEffect, useState } from 'react';
import { getProfile, getDemo, getServerStatus } from './services/api.js';
import { useHashRoute, navigate } from './hooks/useHashRoute.js';
import { AppInfo } from './hooks/useAppInfo.js';
import AppLayout from './layouts/AppLayout.jsx';
import { ConfirmDialog, Loading, ErrorNote, Button, PageHeader } from './components/ui.jsx';
import { button } from './components/form.jsx';
import WelcomePage from './pages/WelcomePage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import FindJobsPage from './pages/FindJobsPage.jsx';
import JobDetailsPage from './pages/JobDetailsPage.jsx';
import ApplicationsPage from './pages/ApplicationsPage.jsx';
import ApplicationPage from './pages/ApplicationPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import QueuePage from './pages/QueuePage.jsx';
import OutreachPage from './pages/OutreachPage.jsx';

const TITLES = { find: 'Jobs', jobs: 'Job', queue: 'Apply list', outreach: 'Outreach', applications: 'Applications', profile: 'My profile', settings: 'Settings' };

function Page({ parts, profile, onProfile }) {
  const [name, id] = parts;
  if (!name) return <DashboardPage profile={profile} />;
  if (name === 'find') return <FindJobsPage />;
  if (name === 'jobs' && id) return <JobDetailsPage key={id} id={id} />;
  if (name === 'applications') return id ? <ApplicationPage key={id} id={id} /> : <ApplicationsPage />;
  if (name === 'queue') return <QueuePage />;
  if (name === 'outreach') return <OutreachPage />;
  if (name === 'profile') return <ProfilePage profile={profile} onProfile={onProfile} />;
  if (name === 'settings') return <SettingsPage profile={profile} onProfile={onProfile} />;
  return <PageHeader title="There is no page here" actions={<a href="#/" className={button.primary}>Go to Home</a>}>The link may be old or mistyped.</PageHeader>;
}

export default function App() {
  const { path, parts } = useHashRoute();
  const [demo, setDemo] = useState(null); // { enabled, active, expiresAt, minutes, owner, canSignIn }
  const [ended, setEnded] = useState(''); // '' | 'demo' | 'owner'
  const [profile, setProfile] = useState(null);
  const [paidAi, setPaidAi] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await getDemo();
      setDemo(d);
      if (!d.enabled || d.active || d.owner) {
        const [p, status] = await Promise.all([getProfile(), getServerStatus()]);
        setProfile(p);
        setPaidAi(status.aiMode === 'claude');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onEnded = () => { setProfile(null); setDemo((d) => { setEnded(d?.owner ? 'owner' : 'demo'); return { ...d, active: false, owner: false }; }); };
    window.addEventListener('demo-ended', onEnded);
    return () => window.removeEventListener('demo-ended', onEnded);
  }, []);

  useEffect(() => { document.title = `${TITLES[parts[0]] ? `${TITLES[parts[0]]} · ` : ''}Job Assistant`; }, [parts]);

  const started = (d) => { setEnded(''); setDemo(d); navigate('/'); load(); };

  const left = () => { setProfile(null); setDemo((d) => ({ ...d, active: false, owner: false })); };

  let body;
  if (loading) body = <div className="grid min-h-screen place-items-center"><Loading /></div>;
  else if (error) {
    body = (
      <div className="mx-auto max-w-lg px-4 py-24">
        <ErrorNote action={<Button kind="secondary" onClick={load}>Try again</Button>}>{error}</ErrorNote>
      </div>
    );
  } else if (demo?.enabled && !demo.active && !demo.owner) body = <WelcomePage demo={demo} ended={ended} onStarted={started} onSignedIn={() => { setEnded(''); navigate('/'); load(); }} />;
  else if (!profile) body = <WelcomePage account={demo?.owner ? demo.account : ''} onLeft={left} onProfile={(p) => { setProfile(p); navigate('/profile'); }} />;
  else {
    body = (
      <AppLayout path={path} demo={demo} onLeft={left}>
        <Page parts={parts} profile={profile} onProfile={setProfile} />
      </AppLayout>
    );
  }
  return (
    <AppInfo.Provider value={{ demo: Boolean(demo?.enabled && !demo.owner), online: Boolean(demo?.owner), paidAi }}>
      {body}
      <ConfirmDialog />
    </AppInfo.Provider>
  );
}
