import { useState } from 'react';
import { savePreferences, getSearchSuggestions } from '../services/api.js';
import { useDraft } from '../hooks/useDraft.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { input, inputBase, Field, TagsField, Choices, Section, Check, numberOrNull } from './form.jsx';
import { Button, ErrorNote, Notice } from './ui.jsx';
import Icon from './Icon.jsx';
import SaveBar from './SaveBar.jsx';

const formValues = (preferences) => ({
  remote: 'any',
  currency: 'USD',
  ...preferences,
  // Older versions stored just a number.
  noticePeriod: /^\d+$/.test(preferences?.noticePeriod ?? '') ? `${preferences.noticePeriod} days` : preferences?.noticePeriod ?? '',
  sources: { remotive: true, arbeitnow: false, adzuna: false, adzunaCountry: 'in', starterCompanies: false, ...preferences?.sources },
});
const COUNTRIES = { at: 'Austria', au: 'Australia', be: 'Belgium', br: 'Brazil', ca: 'Canada', ch: 'Switzerland', de: 'Germany', es: 'Spain', fr: 'France', gb: 'United Kingdom', in: 'India', it: 'Italy', mx: 'Mexico', nl: 'Netherlands', nz: 'New Zealand', pl: 'Poland', sg: 'Singapore', us: 'United States', za: 'South Africa' };

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];
const JOB_TYPES = [['full-time', 'Full-time'], ['part-time', 'Part-time'], ['contract', 'Contract'], ['internship', 'Internship']];
const NOTICE = ['Immediately', '15 days', '30 days', '60 days', '90 days'];

/** A long number is easy to get wrong by a zero, so it is also said in words. */
function payInWords(n, currency) {
  if (!n) return 'Leave empty if you do not want to say.';
  const short = (v) => Number(v.toFixed(2));
  if (currency === 'INR' && n >= 1e5) return `That is ${n >= 1e7 ? `${short(n / 1e7)} crore` : `${short(n / 1e5)} lakh`} rupees a year.`;
  return `That is ${n.toLocaleString()} ${currency ?? ''} a year.`;
}

function NoticePeriod({ value, onChange }) {
  const [other, setOther] = useState(Boolean(value) && !NOTICE.includes(value));
  return (
    <div className="space-y-3">
      <Field label="Notice period" hint="How soon you can start. Used as your answer when a form asks.">
        <select className={input} value={other ? 'other' : value} onChange={(e) => { const o = e.target.value === 'other'; setOther(o); if (!o) onChange(e.target.value); }}>
          <option value="">Not chosen</option>{NOTICE.map((n) => <option key={n}>{n}</option>)}<option value="other">Something else</option>
        </select>
      </Field>
      {other && <Field label="Your notice period"><input className={input} value={value} placeholder="For example: 45 days, can be shorter" onChange={(e) => onChange(e.target.value)} /></Field>}
    </div>
  );
}

export default function SearchSettings({ profile, onSaved, adzunaReady }) {
  const { demo } = useAppInfo();
  const fill = useAction();
  const { draft: p, set, submit, bar } = useDraft(() => formValues(profile.preferences), async (d) => {
    const saved = await savePreferences(d);
    onSaved(saved);
    return formValues(saved.preferences);
  });
  const s = p.sources;
  const setSource = (patch) => set((d) => ({ sources: { ...d.sources, ...patch } }));

  // Fills the form from the resume; nothing is stored until Save.
  const fillFromResume = () => fill.run('fill', async () => {
    const r = await getSearchSuggestions();
    set((d) => ({
      desiredRoles: r.desiredRoles, preferredTechnologies: r.preferredTechnologies, locations: r.locations,
      minExperience: r.minExperience, maxExperience: r.maxExperience, currency: r.currency ?? d.currency,
      sources: { ...d.sources, starterCompanies: true },
    }));
    return true;
  });
  const types = (p.jobTypes ?? []).map((v) => v.toLowerCase());
  const years = (label, key) => <input type="number" min="0" max="60" aria-label={label} className={`${inputBase} w-20 text-center`} value={p[key] ?? ''} onChange={(e) => set({ [key]: numberOrNull(e.target.value) })} />;
  const boards = (label, key, site) => <TagsField label={label} value={s[key]} onChange={(v) => setSource({ [key]: v })} hint={`The name after ${site}/`} />;

  return (
    <form onSubmit={submit} className="space-y-6">
      <Section title="What job do you want?" intro="The app looks for jobs with these titles, and scores each one against your skills." action={<Button kind="secondary" busy={!!fill.busy} onClick={fillFromResume}>Fill from my resume</Button>}>
        {fill.error && <div className="mb-4"><ErrorNote>{fill.error}</ErrorNote></div>}
        <div className="space-y-6">
          <TagsField label="Job titles" value={p.desiredRoles} onChange={(v) => set({ desiredRoles: v })} placeholder="Full Stack Developer" hint="Type a title and press Enter." />
          <TagsField label="Skills you want to use" value={p.preferredTechnologies} onChange={(v) => set({ preferredTechnologies: v })} placeholder="React" hint="Leave empty to use all the skills in your profile." />
          <Choices many label="Type of job" options={[...JOB_TYPES, ...types.filter((v) => !JOB_TYPES.some(([k]) => k === v)).map((v) => [v, v])]} value={types} onChange={(v) => set({ jobTypes: v })} />
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">Experience the job asks for</legend>
            <div className="flex flex-wrap items-center gap-2.5">{years('Least years', 'minExperience')}<span>to</span>{years('Most years', 'maxExperience')}<span>years</span></div>
          </fieldset>
        </div>
      </Section>

      <Section title="Where do you want to work?">
        <div className="space-y-6">
          <TagsField label="Places" value={p.locations} onChange={(v) => set({ locations: v })} placeholder="Pune" hint="Cities or countries. Add Remote if you can work from anywhere." />
          <Choices label="Home or office" value={p.remote} onChange={(v) => set({ remote: v })} options={[['any', 'Anything is fine'], ['remote', 'Only from home'], ['hybrid', 'Partly from home'], ['onsite', 'At the office']]} />
        </div>
      </Section>

      <Section title="Pay and start date" intro="Forms often ask for these two. The app uses them as your answers.">
        <div className="grid items-start gap-x-4 gap-y-6 sm:grid-cols-2">
          <div className="grid grid-cols-[1fr_7rem] gap-x-3">
            <Field label="Pay you expect, per year"><input type="number" min="0" className={input} value={p.expectedSalary ?? ''} onChange={(e) => set({ expectedSalary: numberOrNull(e.target.value) })} /></Field>
            <Field label="Currency"><select className={input} value={p.currency ?? ''} onChange={(e) => set({ currency: e.target.value })}>{[...new Set([...CURRENCIES, p.currency ?? ''])].map((c) => <option key={c}>{c}</option>)}</select></Field>
            <p className="col-span-2 mt-1 text-sm text-soft">{payInWords(p.expectedSalary, p.currency)}</p>
          </div>
          <NoticePeriod value={p.noticePeriod} onChange={(v) => set({ noticePeriod: v })} />
        </div>
      </Section>

      <Section title="Where should the app look?" intro={demo ? undefined : 'These are checked when you press "Find new jobs". Turn on at least one.'}>
        {demo ? <Notice title="The demo looks through sample jobs">In the full version you choose real job boards and company career pages here.</Notice> : (
          <>
            <div className="space-y-4">
              <Check checked={!!s.starterCompanies} onChange={(v) => setSource({ starterCompanies: v })}><b>Company career pages</b><br /><span className="text-soft">About 60 companies that hire in India or remotely. Most of their forms can be filled in for you.</span></Check>
              <Check checked={!!s.remotive} onChange={(v) => setSource({ remotive: v })}><b>Remotive</b><br /><span className="text-soft">Remote jobs from all over the world. Checked at most every 6 hours.</span></Check>
              <Check checked={!!s.arbeitnow} onChange={(v) => setSource({ arbeitnow: v })}><b>Arbeitnow</b><br /><span className="text-soft">Mostly Germany and the rest of Europe.</span></Check>
              <Check checked={!!s.adzuna} disabled={!adzunaReady && !s.adzuna} onChange={(v) => setSource({ adzuna: v })}><b>Adzuna</b><br /><span className="text-soft">India and 18 other countries. {adzunaReady ? '' : 'Needs a free key: see the README.'}</span></Check>
              {s.adzuna && <div className="max-w-xs pl-8"><Field label="Country"><select className={input} value={s.adzunaCountry} onChange={(e) => setSource({ adzunaCountry: e.target.value })}>{Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div>}
            </div>
            <details className="group mt-6 border-t border-line pt-4">
              <summary className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-pine">Add more companies<Icon name="down" size={16} className="transition-transform group-open:rotate-180" /></summary>
              <p className="mt-1 text-soft">Many companies use one of these four services for their job page. Open the company's job page and look at its address.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {boards('Greenhouse', 'greenhouseBoards', 'boards.greenhouse.io')}{boards('Lever', 'leverCompanies', 'jobs.lever.co')}
                {boards('Ashby', 'ashbyBoards', 'jobs.ashbyhq.com')}{boards('SmartRecruiters', 'smartRecruitersCompanies', 'jobs.smartrecruiters.com')}
              </div>
            </details>
          </>
        )}
      </Section>
      <SaveBar {...bar} label="Save preferences" next={['#/find', 'Go to Jobs and find new ones']} />
    </form>
  );
}
