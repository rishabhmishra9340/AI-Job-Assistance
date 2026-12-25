import { useEffect, useState } from 'react';
import { getServerStatus, closeAssistantBrowser } from '../services/api.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { useHashRoute } from '../hooks/useHashRoute.js';
import { Section } from '../components/form.jsx';
import { Button, ErrorNote, Loading, PageHeader } from '../components/ui.jsx';
import SearchSettings from '../components/SearchSettings.jsx';
import WritingSettings from '../components/WritingSettings.jsx';

const LABEL = { skills: 'Skills', experience: 'experience', title: 'job title', location: 'place and pay' };

function About({ status, onStatus }) {
  const { demo, online } = useAppInfo();
  const [error, setError] = useState('');
  const rows = [
    ['How it reads and writes', status.aiMode === 'claude' ? `Claude (${status.claudeModel}). Each use costs money.` : 'With fixed rules. Free: no paid AI is used.'],
    ['How scores are made', Object.entries(status.matchingWeights).map(([k, w]) => `${LABEL[k]} ${Math.round(w * 100)}%`).join(', ')],
    ...(demo ? [] : [
      ['Automatic search', status.discoveryCron ? `On (${status.discoveryCron})${status.autoMatch ? ', with scoring' : ''}` : 'Off'],
      ['Filling in forms', online ? 'Only on your own computer' : status.playwrightInstalled ? 'Ready' : 'Not installed'],
    ]),
  ];
  return (
    <Section title="About this app" intro={demo || online ? undefined : 'Set in the file backend/.env. Restart the app after changing it.'}>
      <dl className="space-y-4">{rows.map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
      {status.browserOpen && (
        <div className="mt-5"><Button kind="secondary" onClick={() => closeAssistantBrowser().then(() => onStatus({ ...status, browserOpen: false })).catch((e) => setError(e.message))}>Close the form-filling browser</Button></div>
      )}
      <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>
    </Section>
  );
}

const TABS = [['', 'Job preferences'], ['writing', 'Letter and answers'], ['about', 'About']];

const INTRO = {
  '': 'Tell the app what job you want and where. Save, then go to Jobs and press "Find new jobs".',
  writing: 'Write your letter and usual answers once. Every new application starts from them.',
};

export default function SettingsPage({ profile, onProfile }) {
  const { parts } = useHashRoute();
  const tab = parts[1] ?? '';
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getServerStatus().then(setStatus).catch((e) => setError(e.message)); }, []);
  return (
    <>
      <PageHeader title="Settings">{INTRO[tab]}</PageHeader>
      <nav aria-label="Settings" className="-mx-4 mb-6 flex overflow-x-auto border-b border-line px-4 lg:mx-0 lg:px-0">
        {TABS.map(([key, label]) => (
          <a key={key} href={`#/settings${key && `/${key}`}`} aria-current={tab === key ? 'page' : undefined}
            className={`-mb-px min-h-11 whitespace-nowrap border-b-3 px-3 py-2.5 font-semibold ${tab === key ? 'border-pine text-pine' : 'border-transparent text-soft hover:text-ink'}`}>{label}</a>
        ))}
      </nav>
      {error ? <ErrorNote>{error}</ErrorNote> : !status ? <Loading />
        : tab === 'writing' ? <WritingSettings profile={profile} onSaved={onProfile} />
        : tab === 'about' ? <About status={status} onStatus={setStatus} />
        : <SearchSettings profile={profile} onSaved={onProfile} adzunaReady={status.adzunaConfigured} />}
    </>
  );
}
