import { input, button, Field } from './form.jsx';
import Icon from './Icon.jsx';

const lines = (list) => (list ?? []).join('\n');
export const hasTailoredText = (r) => Boolean(r?.headline || r?.experience?.length);

function asText({ professionalSummary, resume: r }) {
  const out = [r.headline, '', 'SUMMARY', professionalSummary, '', 'SKILLS', (r.highlightedSkills ?? []).join(', '), '', 'EXPERIENCE'];
  for (const e of r.experience ?? []) out.push(`${e.title}, ${e.company} (${e.dates})`, ...e.bullets.map((b) => `• ${b}`), '');
  if (r.projects?.length) out.push('PROJECTS', ...r.projects.flatMap((p) => [p.name, ...p.bullets.map((b) => `• ${b}`), '']));
  return out.filter((l) => l != null).join('\n');
}
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Older applications may have a plain-text resume version. It can still be edited and downloaded. */
export default function TailoredText({ draft, locked, company, edit }) {
  const r = draft.resume;
  return (
    <details className="group mt-6 border-t border-line pt-4">
      <summary className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-pine">Plain-text version<Icon name="down" size={16} className="transition-transform group-open:rotate-180" /></summary>
      <div className="mt-3 space-y-4">
        <Field label="Headline"><input className={input} disabled={locked} value={r.headline ?? ''} onChange={(e) => edit((d) => { d.resume.headline = e.target.value; })} /></Field>
        <Field label="Skills shown first"><input className={input} disabled={locked} value={(r.highlightedSkills ?? []).join(', ')} onChange={(e) => edit((d) => { d.resume.highlightedSkills = e.target.value.split(',').map((s) => s.trimStart()); })} /></Field>
        {(r.experience ?? []).map((x, i) => (
          <Field key={i} label={`${x.title}, ${x.company}`} hint="One point on each line.">
            <textarea className={input} rows={Math.max(3, x.bullets.length + 1)} disabled={locked} value={lines(x.bullets)} onChange={(e) => edit((d) => { d.resume.experience[i].bullets = e.target.value.split('\n'); })} />
          </Field>
        ))}
        {(r.projects ?? []).map((p, i) => (
          <Field key={i} label={`Project: ${p.name}`} hint="One point on each line.">
            <textarea className={input} rows={Math.max(2, p.bullets.length + 1)} disabled={locked} value={lines(p.bullets)} onChange={(e) => edit((d) => { d.resume.projects[i].bullets = e.target.value.split('\n'); })} />
          </Field>
        ))}
        <button type="button" className={button.secondary} onClick={() => download(`resume-${company || 'job'}.txt`, asText(draft))}>Download as text</button>
      </div>
    </details>
  );
}
