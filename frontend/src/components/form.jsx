import { useId, useState } from 'react';
import Icon from './Icon.jsx';

// Base field style without a width, for fields that set their own; `input` is the full-width default.
export const inputBase = 'min-h-11 rounded-lg border border-field bg-card px-3 py-2 text-base placeholder:text-soft/80 disabled:bg-page disabled:text-soft sm:text-[15px]';
export const input = `w-full ${inputBase} [select&]:pr-10`;

const base = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-[15px] font-semibold transition-colors disabled:opacity-50';
export const button = {
  primary: `${base} bg-pine text-white enabled:hover:bg-pine-dark [a&]:hover:bg-pine-dark`,
  secondary: `${base} border border-field bg-card text-ink hover:bg-page`,
  danger: `${base} bg-rust text-white hover:bg-rust/90`,
  quiet: `${base} px-3 text-soft hover:bg-ink/5 hover:text-ink`,
  link: 'inline-flex items-center gap-1 font-semibold text-pine underline-offset-4 hover:underline disabled:opacity-50',
};


export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-soft">{hint}</span>}
    </label>
  );
}

export function Section({ title, intro, children, action, id }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold">{title}</h2>
            {intro && <p className="mt-0.5 max-w-2xl text-soft">{intro}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const sentences = (list) => (list ?? []).join('\n');
const toSentences = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

/** Whole sentences, one on each line. */
export function LinesField({ label, value, onChange, hint = 'One on each line.', rows = 4 }) {
  // Keep the raw text while typing, so spaces and new lines aren't eaten mid-edit.
  const [text, setText] = useState(sentences(value));
  if (JSON.stringify(toSentences(text)) !== JSON.stringify(toSentences(sentences(value)))) setText(sentences(value));
  return (
    <Field label={label} hint={hint}>
      <textarea className={input} rows={rows} value={text} onChange={(e) => { setText(e.target.value); onChange(toSentences(e.target.value)); }} />
    </Field>
  );
}

const withPending = (tags, text) => (text.trim() && !tags.includes(text.trim()) ? [...tags, text.trim()] : tags);

/** Short values as tags: type one and press Enter (or a comma); × takes one away. */
export function TagsField({ label, value, onChange, hint, placeholder = 'Type and press Enter' }) {
  const id = useId();
  const [tags, setTags] = useState(value ?? []);
  const [text, setText] = useState('');
  // A new value from outside (e.g. "Fill from my resume") replaces the tags; the user's own typing doesn't.
  if (JSON.stringify(withPending(tags, text)) !== JSON.stringify(value ?? [])) { setTags(value ?? []); setText(''); }
  // What is still being typed counts already, so Save never misses it.
  const update = (nextTags, nextText) => { setTags(nextTags); setText(nextText); onChange(withPending(nextTags, nextText)); };
  const type = (raw) => {
    const parts = raw.split(/[,\n]/);
    const rest = parts.pop();
    update(parts.reduce(withPending, tags), rest);
  };
  const finish = () => text && update(withPending(tags, text), '');
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-field bg-card p-1.5 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-sun">
        {tags.map((t) => (
          <span key={t} className="inline-flex min-h-8 max-w-full items-center rounded-md bg-pine-tint pl-2.5 text-[15px] font-medium text-pine-dark">
            <span className="min-w-0 break-words">{t}</span>
            <button type="button" aria-label={`Remove ${t}`} className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-pine/15" onClick={() => update(tags.filter((x) => x !== t), text)}><Icon name="close" size={13} /></button>
          </span>
        ))}
        <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className="min-h-8 min-w-36 flex-1 bg-transparent px-1.5 text-base outline-none placeholder:text-soft/80 sm:text-[15px]" value={text} placeholder={tags.length ? 'Add another' : placeholder}
          onChange={(e) => type(e.target.value)} onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); finish(); }
            if (e.key === 'Backspace' && !text && tags.length) update(tags.slice(0, -1), '');
          }} />
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-soft">{hint}</p>}
    </div>
  );
}

/** A few fixed choices, all visible. `options`: [value, label]. With `many`, `value` is a list. */
export function Choices({ label, options, value, onChange, many = false, hint, disabled }) {
  const name = useId();
  const isOn = (v) => (many ? value.includes(v) : value === v);
  const pick = (v) => onChange(!many ? v : isOn(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <label key={v} className="cursor-pointer">
            <input type={many ? 'checkbox' : 'radio'} name={name} className="peer sr-only" checked={isOn(v)} onChange={() => pick(v)} />
            <span className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-field bg-card px-3.5 text-[15px] font-medium peer-checked:border-pine peer-checked:bg-pine-tint peer-checked:font-semibold peer-checked:text-pine-dark peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sun">
              {isOn(v) && <Icon name="check" size={15} />}{text}
            </span>
          </label>
        ))}
      </div>
      {hint && <p className="mt-1 text-sm text-soft">{hint}</p>}
    </fieldset>
  );
}

export function Check({ checked, onChange, children, disabled }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="mt-1 size-5 shrink-0 accent-pine" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export const numberOrNull = (v) => (v === '' ? null : Number(v));
