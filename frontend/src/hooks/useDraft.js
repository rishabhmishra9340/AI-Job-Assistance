import { useCallback, useState } from 'react';
import { useAction } from './useAction.js';
import { useLeaveGuard } from './useHashRoute.js';
import { confirmAction } from '../components/ui.jsx';

export const askToLeave = () => confirmAction({ title: 'Leave without saving?', body: 'Your changes on this page will be lost.', yes: 'Leave', no: 'Stay', danger: true });

/** A form's values, with "unsaved changes" and saving taken care of. `save(draft)` returns the stored values. */
export function useDraft(initial, save) {
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  useLeaveGuard(dirty, askToLeave);
  const set = useCallback((patch) => {
    setDraft((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) }));
    setDirty(true);
    setError('');
  }, [setError]);
  const submit = (e) => {
    e?.preventDefault();
    return run('save', async () => {
      setDraft(await save(draft)); // show exactly what was stored
      setDirty(false);
      setSaved(true);
    });
  };
  return { draft, set, submit, setError, bar: { dirty, saving: !!busy, saved, error } };
}
