import { Button } from './ui.jsx';
import Icon from './Icon.jsx';

/** Stays in view while a long form has unsaved changes. */
export default function SaveBar({ dirty, saving, saved, error, label = 'Save changes', next }) {
  return (
    <div className={`${dirty || error ? 'sticky bottom-20 z-10 border-field shadow-float lg:bottom-4' : 'border-line'} flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border bg-card px-5 py-3`}>
      <Button type="submit" disabled={!dirty} busy={saving} busyLabel="Saving…">{label}</Button>
      {error ? <p role="alert" className="min-w-0 flex-1 text-rust">{error}</p>
        : <p role="status" className="flex items-center gap-1.5 text-soft">{dirty ? 'You have unsaved changes' : saved ? <><Icon name="check" className="text-leaf" />Saved</> : 'Nothing to save'}</p>}
      {next && saved && !dirty && !error && <a href={next[0]} className="inline-flex items-center gap-1 font-semibold text-pine underline-offset-4 hover:underline">{next[1]}<Icon name="right" size={16} /></a>}
    </div>
  );
}
