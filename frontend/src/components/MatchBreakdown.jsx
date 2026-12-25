import { Chips, Notice } from './ui.jsx';

const DIMENSIONS = [
  ['skills', 'Skills', 45],
  ['experience', 'Experience', 20],
  ['title', 'Job title', 20],
  ['location', 'Place and pay', 15],
];

/** Why a job got its score, in the order a person would ask. */
export default function MatchBreakdown({ match: m }) {
  if (m?.status === 'filtered') return <p>This job was left out: {m.explanation}.</p>;
  if (m?.status === 'error') return <Notice tone="bad" title="This job could not be scored">{m.error}</Notice>;
  if (m?.status !== 'scored') return <p className="text-soft">This job has no score yet. Press "Score this job" above.</p>;
  return (
    <div className="space-y-6">
      {m.hardBlockers?.length > 0 && <Notice tone="bad" title="Check this first">{m.hardBlockers.join('; ')}</Notice>}
      <div className="grid gap-5 sm:grid-cols-2">
        <div><h3 className="mb-2 font-semibold">You have</h3><Chips items={m.matchingSkills} tone="bg-leaf-tint text-leaf" empty="None of the skills it names" /></div>
        <div>
          <h3 className="mb-2 font-semibold">Asked for, but not in your profile</h3>
          <Chips items={m.missingSkills} tone="bg-rust-tint text-rust" empty="Nothing: you cover it all" />
          {m.missingPreferredSkills?.length > 0 && <div className="mt-3"><p className="mb-1.5 text-sm text-soft">Nice to have</p><Chips items={m.missingPreferredSkills} tone="bg-sun-tint text-sun-ink" /></div>}
        </div>
      </div>
      <div>
        <h3 className="font-semibold">How the score adds up</h3>
        <ul className="mt-3 space-y-4">
          {DIMENSIONS.map(([key, label, weight]) => {
            const d = m.dimensions?.[key];
            if (!d) return null;
            return (
              <li key={key} className="grid gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr_2.5rem] sm:items-center">
                <p className="flex justify-between font-medium sm:block">{label} <span className="text-sm font-normal text-soft">{weight}% of score</span></p>
                <div aria-hidden="true" className="h-2 rounded-full bg-line"><div className="h-2 rounded-full bg-pine" style={{ width: `${d.score}%` }} /></div>
                <p className="hidden text-right font-semibold tabular-nums sm:block">{d.score}</p>
                <p className="text-sm text-soft sm:col-start-2 sm:col-end-4"><span className="font-semibold text-ink sm:sr-only">{d.score} of 100. </span>{d.reason}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
