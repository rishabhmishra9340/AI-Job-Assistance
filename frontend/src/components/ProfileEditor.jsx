import { saveProfile } from '../services/api.js';
import { useDraft } from '../hooks/useDraft.js';
import { input, Field, Section, TagsField, LinesField, numberOrNull } from './form.jsx';
import { Button } from './ui.jsx';
import Icon from './Icon.jsx';
import SaveBar from './SaveBar.jsx';

const EMPTY = {
  companies: { name: '', title: '', startDate: '', endDate: '', summary: '' },
  projects: { name: '', description: '', technologies: [] },
  education: { institution: '', degree: '', field: '', year: '' },
};

/** Jobs, projects or schools: each one is a closed row that opens to edit. */
function Entries({ title, kind, one, items, onChange, heading, children }) {
  const update = (i, patch) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <Section title={title} action={<Button kind="secondary" icon="plus" onClick={() => onChange([...items, { ...EMPTY[kind] }])}>Add {one}</Button>}>
      {items.length === 0 && <p className="text-soft">Nothing here yet.</p>}
      <div className="space-y-3">
        {items.map((item, i) => {
          const [name, detail] = heading(item);
          return (
            <details key={i} className="group rounded-xl border border-line" open={!name || undefined}>
              <summary className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
                <span className="min-w-0"><span className="block font-semibold">{name || `New ${one}`}</span>{detail && <span className="block text-sm text-soft">{detail}</span>}</span>
                <Icon name="down" className="text-soft transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-line p-4">
                <div className="grid gap-4 sm:grid-cols-2">{children(item, (patch) => update(i, patch))}</div>
                <Button kind="quiet" className="mt-3 text-rust" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove this {one}</Button>
              </div>
            </details>
          );
        })}
      </div>
    </Section>
  );
}

export default function ProfileEditor({ profile, onSaved }) {
  const { draft, set, submit, bar } = useDraft(profile, async (d) => {
    const { resume, preferences, writing, _id, createdAt, updatedAt, __v, ...body } = d;
    const saved = await saveProfile(body);
    onSaved(saved);
    return saved;
  });
  const text = (label, key, props = {}) => (
    <Field label={label} hint={props.hint}><input {...{ ...props, hint: undefined }} className={input} value={draft[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );
  const link = (label, key) => (
    <Field label={label}><input inputMode="url" className={input} value={draft.links?.[key] ?? ''} onChange={(e) => set({ links: { ...draft.links, [key]: e.target.value } })} /></Field>
  );
  const part = (item, update) => (label, key) => <Field label={label}><input className={input} value={item[key] ?? ''} onChange={(e) => update({ [key]: e.target.value })} /></Field>;
  const long = (item, update) => (label, key, rows = 4) => (
    <Field label={label} className="sm:col-span-2"><textarea className={input} rows={rows} value={item[key] ?? ''} onChange={(e) => update({ [key]: e.target.value })} /></Field>
  );

  return (
    <form onSubmit={submit} className="space-y-6">
      <Section title="About you" intro="Used to fill in application forms.">
        <div className="grid gap-4 sm:grid-cols-2">
          {text('Full name', 'fullName', { autoComplete: 'name' })}
          {text('Current job title', 'currentTitle')}
          {text('Email', 'email', { type: 'email', autoComplete: 'email' })}
          {text('Phone', 'phone', { type: 'tel', autoComplete: 'tel' })}
          {text('Where you live', 'location', { placeholder: 'City, country' })}
          <Field label="Years of experience"><input type="number" step="0.1" min="0" max="60" className={input} value={draft.totalExperienceYears ?? ''} onChange={(e) => set({ totalExperienceYears: numberOrNull(e.target.value) })} /></Field>
          {text('Right to work', 'workAuthorization', { placeholder: 'For example: Indian citizen, needs a visa for the US', hint: 'Forms often ask this. The app never guesses it.' })}
          {link('LinkedIn', 'linkedin')}
          {link('GitHub', 'github')}
          {link('Website', 'portfolio')}
        </div>
      </Section>
      <Section title="Skills" intro="These count for almost half of every score.">
        <div className="space-y-4">
          <TagsField label="Technical skills" hint="Type a skill and press Enter." value={draft.technicalSkills} onChange={(v) => set({ technicalSkills: v })} />
          <TagsField label="Frameworks" value={draft.frameworks} onChange={(v) => set({ frameworks: v })} />
          <LinesField label="What you usually do at work" rows={6} value={draft.keyResponsibilities} onChange={(v) => set({ keyResponsibilities: v })} />
        </div>
      </Section>
      <Entries title="Work experience" kind="companies" one="job" items={draft.companies ?? []} onChange={(companies) => set({ companies })}
        heading={(c) => [[c.title, c.name].filter(Boolean).join(', '), [c.startDate, c.endDate].filter(Boolean).join(' to ')]}>
        {(c, update) => {
          const f = part(c, update);
          return <>{f('Company', 'name')}{f('Job title', 'title')}{f('From', 'startDate')}{f('To', 'endDate')}{long(c, update)('What you did', 'summary')}</>;
        }}
      </Entries>
      <Entries title="Projects" kind="projects" one="project" items={draft.projects ?? []} onChange={(projects) => set({ projects })}
        heading={(p) => [p.name, (p.technologies ?? []).join(', ')]}>
        {(p, update) => <>{part(p, update)('Name', 'name')}<TagsField label="Made with" value={p.technologies} onChange={(v) => update({ technologies: v })} />{long(p, update)('What it is', 'description', 3)}</>}
      </Entries>
      <Entries title="Education" kind="education" one="school" items={draft.education ?? []} onChange={(education) => set({ education })}
        heading={(e) => [e.degree || e.institution, [e.degree && e.institution, e.year].filter(Boolean).join(', ')]}>
        {(e, update) => { const f = part(e, update); return <>{f('School', 'institution')}{f('Degree', 'degree')}{f('Subject', 'field')}{f('Year', 'year')}</>; }}
      </Entries>
      <SaveBar {...bar} label="Save profile" />
    </form>
  );
}
