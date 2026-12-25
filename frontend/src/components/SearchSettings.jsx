import { savePreferences, getSearchSuggestions } from '../services/api.js';
import { useDraft } from '../hooks/useDraft.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { input, Field, ListField, Section, Check, numberOrNull } from './form.jsx';
import { Button, ErrorNote, Notice } from './ui.jsx';
import Icon from './Icon.jsx';
import SaveBar from './SaveBar.jsx';

const formValues = (preferences) => ({
  remote: 'any',
  currency: 'USD',
  ...preferences,
  sources: { remotive: true, arbeitnow: false, adzuna: false, adzunaCountry: 'in', starterCompanies: false, ...preferences?.sources },
});
const COUNTRIES = { at: 'Austria', au: 'Australia', be: 'Belgium', br: 'Brazil', ca: 'Canada', ch: 'Switzerland', de: 'Germany', es: 'Spain', fr: 'France', gb: 'United Kingdom', in: 'India', it: 'Italy', mx: 'Mexico', nl: 'Netherlands', nz: 'New Zealand', pl: 'Poland', sg: 'Singapore', us: 'United States', za: 'South Africa' };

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
  const number = (label, key, props) => <Field label={label}><input type="number" min="0" className={input} value={p[key] ?? ''} onChange={(e) => set({ [key]: numberOrNull(e.target.value) })} {...props} /></Field>;
  const boards = (label, key, site) => <ListField label={label} value={s[key]} onChange={(v) => setSource({ [key]: v })} hint={`The name after ${site}/`} />;

  return (
    <form onSubmit={submit} className="space-y-6">
      <Section title="The job you want" intro="Used to find jobs and to score them." action={<Button kind="secondary" busy={!!fill.busy} onClick={fillFromResume}>Fill from my resume</Button>}>
        {fill.error && <div className="mb-4"><ErrorNote>{fill.error}</ErrorNote></div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <ListField label="Job titles" value={p.desiredRoles} onChange={(v) => set({ desiredRoles: v })} placeholder="Full Stack Developer, Node.js Developer" />
          <ListField label="Skills you want to use" value={p.preferredTechnologies} onChange={(v) => set({ preferredTechnologies: v })} hint="Empty means: the skills in your profile." />
          <ListField label="Places" value={p.locations} onChange={(v) => set({ locations: v })} placeholder="Pune, Bengaluru, Remote" />
          <Field label="Where you work">
            <select className={input} value={p.remote} onChange={(e) => set({ remote: e.target.value })}>
              <option value="any">Anywhere is fine</option><option value="remote">Only from home</option><option value="hybrid">Partly from home</option><option value="onsite">At the office</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">{number('Years asked for, from', 'minExperience', { max: 60 })}{number('to', 'maxExperience', { max: 60 })}</div>
          <div className="grid grid-cols-[2fr_1fr] gap-3">
            {number('Pay you expect, per year', 'expectedSalary')}
            <Field label="Currency"><input className={input} maxLength={10} value={p.currency ?? ''} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} /></Field>
          </div>
          <ListField label="Type of job" value={p.jobTypes} onChange={(v) => set({ jobTypes: v })} placeholder="full-time, contract" />
          <Field label="Notice period" hint="Forms often ask when you can start."><input className={input} value={p.noticePeriod ?? ''} onChange={(e) => set({ noticePeriod: e.target.value })} placeholder="For example: 30 days" /></Field>
        </div>
      </Section>

      <Section title="Where to look" intro='What "Find new jobs" checks. Only sites that allow it.'>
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
      <SaveBar {...bar} label="Save preferences" />
    </form>
  );
}
