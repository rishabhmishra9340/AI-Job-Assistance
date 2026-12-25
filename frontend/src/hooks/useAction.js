import { useCallback, useState } from 'react';

/** Runs one thing at a time and remembers which one is running and what went wrong. */
export function useAction() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const run = useCallback(async (name, fn) => {
    setBusy(name);
    setError('');
    try {
      return await fn();
    } catch (err) {
      setError(err.message);
      return undefined;
    } finally {
      setBusy('');
    }
  }, []);
  return { busy, error, run, setError };
}
