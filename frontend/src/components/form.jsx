import { useState } from 'react';

// Base field style without a width, for fields that set their own; `input` is the full-width default.
export const inputBase = 'min-h-11 rounded-lg border border-field bg-card px-3 py-2 text-base placeholder:text-soft/80 disabled:bg-page disabled:text-soft sm:text-[15px]';
export const input = `w-full ${inputBase}`;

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

/** Several values: short ones with commas between them, or (`lines`) whole sentences, one on each line. */
export function ListField({ label, value, onChange, hint, placeholder, rows = 1, lines = false }) {
  const toText = (list) => (list ?? []).join(lines ? '\n' : ', ');
  const toList = (t) => t.split(lines ? '\n' : ',').map((s) => s.trim()).filter(Boolean);
  // Keep the raw text while typing so commas and spaces aren't eaten mid-edit.
  const [text, setText] = useState(toText(value));
  // A new value from outside (e.g. "Fill from my resume") replaces the text; the user's own typing doesn't.
  if (JSON.stringify(toList(text)) !== JSON.stringify(toList(toText(value)))) setText(toText(value));
  return (
    <Field label={label} hint={hint ?? (lines ? 'One on each line.' : 'Put a comma between each one.')}>
      <textarea className={input} rows={rows} value={text} placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          onChange(toList(e.target.value));
        }} />
    </Field>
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
