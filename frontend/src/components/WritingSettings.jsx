import { useEffect, useState } from 'react';
import { saveWriting, getWritingDefaults } from '../services/api.js';
import { useDraft } from '../hooks/useDraft.js';
import { input, button, Field, Section } from './form.jsx';
import { Button } from './ui.jsx';
import SaveBar from './SaveBar.jsx';

// Your cover letter template and saved answers. Write them once; every application reuses them.
const formValues = (writing) => ({
  coverLetterTemplate: writing?.coverLetterTemplate ?? '',
  answers: (writing?.answers ?? []).map(({ question, answer }) => ({ question, answer })),
});

export default function WritingSettings({ profile, onSaved }) {
  const [defaults, setDefaults] = useState(null);
  useEffect(() => { getWritingDefaults().then(setDefaults).catch(() => {}); }, []);
  const { draft: w, set, submit, bar } = useDraft(() => formValues(profile.writing), async (d) => {
    const saved = await saveWriting({ coverLetterTemplate: d.coverLetterTemplate, answers: d.answers.filter((a) => a.question.trim()) });
    onSaved(saved);
    return formValues(saved.writing);
  });
  const setAnswer = (i, patch) => set({ answers: w.answers.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const own = Boolean(w.coverLetterTemplate.trim());

  return (
    <form onSubmit={submit} className="space-y-6">
      <Section title="Cover letter" intro="Every new letter starts from this text. Words in { } are filled in for each job."
        action={own && <button type="button" className={button.link} onClick={() => set({ coverLetterTemplate: '' })}>Use the standard letter</button>}>
        <Field label="Letter text" hint={defaults && <>You can use: {defaults.placeholders.map((p) => `{${p}}`).join(' ')}. If one is empty in your profile, its line is left out.</>}>
          <textarea className={input} rows={14} value={own ? w.coverLetterTemplate : defaults?.coverLetterTemplate ?? ''} onChange={(e) => set({ coverLetterTemplate: e.target.value })} />
        </Field>
      </Section>
      <Section title="Saved answers" intro="For questions that many forms ask. When a form asks something similar, your answer is used."
        action={<Button kind="secondary" icon="plus" onClick={() => set({ answers: [...w.answers, { question: '', answer: '' }] })}>Add answer</Button>}>
        {w.answers.length === 0 && <p className="text-soft">None yet. Answers you give on the apply list are saved here too.</p>}
        <div className="space-y-4">
          {w.answers.map((a, i) => (
            <div key={i} className="space-y-3 rounded-xl border border-line p-4">
              <Field label="Question"><input className={input} minLength={3} placeholder="Why do you want to work at {company}?" value={a.question} onChange={(e) => setAnswer(i, { question: e.target.value })} /></Field>
              <Field label="Your answer"><textarea className={input} rows={3} value={a.answer} onChange={(e) => setAnswer(i, { answer: e.target.value })} /></Field>
              <Button kind="quiet" className="text-rust" onClick={() => set({ answers: w.answers.filter((_, j) => j !== i) })}>Remove this answer</Button>
            </div>
          ))}
        </div>
      </Section>
      <SaveBar {...bar} label="Save letter and answers" />
    </form>
  );
}
