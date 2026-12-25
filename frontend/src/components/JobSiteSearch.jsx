import { useEffect, useState } from 'react';
import { getSearchLinks } from '../services/api.js';
import { button } from './form.jsx';
import { CopyButton, ErrorNote, Loading, external } from './ui.jsx';
import Icon from './Icon.jsx';

// LinkedIn, Naukri and Indeed are searched by you, in your own browser: these are plain links.
// Nothing reads those sites. To keep a job you find there, paste its text into "Add a job".
export default function JobSiteSearch() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getSearchLinks().then(setData).catch((e) => setError(e.message)); }, []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;

  const { terms, platforms } = data;
  const words = [
    ...terms.roles.map((r) => ['Job title', r]), ['Location', terms.locations.join(', ')], ['Work mode', terms.workMode],
    ['Experience', terms.experience], ['Skills', terms.technologies.join(', ')],
  ].filter(([, v]) => v);
  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-soft">These sites don't allow apps to read them, so you search there and bring back what you like: copy the job's text and use <b className="text-ink">Add a job</b> above.</p>
      <ul className="grid gap-4 md:grid-cols-3">
        {platforms.map((p) => (
          <li key={p.id} className="rounded-xl border border-line p-4">
            <a className={button.link} href={p.homeUrl} {...external}>Open {p.name}<Icon name="out" size={15} /></a>
            {p.searches.length > 0 ? (
              <ul className="mt-3 space-y-2">{p.searches.map((s) => <li key={s.url}><a className="text-sm underline underline-offset-4 hover:text-pine" href={s.url} {...external}>{s.label}</a></li>)}</ul>
            ) : <p className="mt-2 text-sm text-soft">Opens the home page. Paste your search words there.</p>}
          </li>
        ))}
      </ul>
      <div>
        <h3 className="font-semibold">Search words to copy</h3>
        {terms.roles.length === 0 ? <p className="mt-1 text-soft">Add the job titles you want in <a className="underline" href="#/settings">Settings</a> first.</p> : (
          <dl className="mt-2 divide-y divide-line">
            {words.map(([label, value]) => (
              <div key={label + value} className="flex items-center gap-4 py-2">
                <dt className="w-24 shrink-0 text-sm text-soft">{label}</dt>
                <dd className="flex min-w-0 flex-1 items-center justify-between gap-3"><span className="min-w-0 break-words">{value}</span><CopyButton text={value} what={value} /></dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
