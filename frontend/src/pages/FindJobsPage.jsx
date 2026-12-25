import { useCallback, useEffect, useRef, useState } from 'react';
import { discoverJobs, startMatching, matchStatus, listJobs, getStats } from '../services/api.js';
import { useDebounced } from '../hooks/useDebounced.js';
import { useHashRoute } from '../hooks/useHashRoute.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { input, button, Section, Field } from '../components/form.jsx';
import { Button, Empty, ErrorNote, Loading, Notice, PageHeader, plural, STATUS } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import ImportJob from '../components/ImportJob.jsx';
import JobSiteSearch from '../components/JobSiteSearch.jsx';
import JobCard from '../components/JobCard.jsx';

const EMPTY = { q: '', minScore: '', maxExperience: '', show: '', sort: 'score' };
const LIMIT = 200;
const toQuery = ({ show, ...rest }) => ({ ...rest, limit: LIMIT, ...(show === 'hidden' ? { hidden: 'true' } : { applicationStatus: show }) });

/** What the search found, source by source. */
function SearchResult({ summary }) {
  const added = summary.reduce((n, r) => n + r.added, 0);
  const failed = summary.filter((r) => r.error);
  return (
    <Notice tone={added ? 'good' : failed.length ? 'todo' : 'info'} title={added ? `${plural(added, 'new job')} found` : 'No new jobs this time'}>
      <details>
        <summary className="inline-flex items-center gap-1 font-medium underline underline-offset-4">What was checked<Icon name="down" size={14} /></summary>
        <ul className="mt-2 space-y-1">
          {summary.map((r) => (
            <li key={r.source}>
              <b>{r.source}:</b>{' '}
              {r.error ? `could not be read (${r.error})`
                : r.skipped ? `checked a short while ago${r.nextAllowedAt ? `, can be checked again after ${new Date(r.nextAllowedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`
                : `${plural(r.fetched, 'job')} read, ${r.relevant} fit your search, ${r.added} new`}
              {r.warning && ` (${r.warning})`}
            </li>
          ))}
        </ul>
      </details>
    </Notice>
  );
}

export default function FindJobsPage() {
  const { paidAi } = useAppInfo();
  const { parts } = useHashRoute();
  const [filters, setFilters] = useState(() => ({ ...EMPTY, minScore: parts[1] === 'good' ? '65' : '' }));
  const [jobs, setJobs] = useState(null);
  const [stats, setStats] = useState(null);
  const [summary, setSummary] = useState(null);
  const [scoring, setScoring] = useState(null);
  const [adding, setAdding] = useState(false);
  const [listError, setListError] = useState('');
  const { busy, error, run } = useAction();
  const query = useDebounced(filters);
  const latest = useRef(0);
  const timer = useRef(null);
  const mounted = useRef(true);
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));

  // Answers can arrive out of order while typing: only the newest one is shown.
  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const [list, s] = await Promise.all([listJobs(toQuery(query)), getStats()]);
      if (mine !== latest.current || !mounted.current) return;
      setJobs(list.jobs);
      setStats(s);
      setListError('');
    } catch (e) {
      if (mine === latest.current && mounted.current) setListError(e.message);
    }
  }, [query]);
  useEffect(() => { load(); }, [load]);
  const loadRef = useRef(load);
  loadRef.current = load;

  // Follows scoring in the background until it is done.
  const follow = useCallback(async (state) => {
    if (!mounted.current) return;
    // The new scores are loaded before "Scoring jobs" goes away, so old ones never flash up again.
    if (!state.running) await loadRef.current();
    if (!mounted.current) return;
    setScoring(state);
    if (!state.running) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => matchStatus().then(follow).catch(() => { setScoring(null); loadRef.current(); }), 700);
  }, []);
  useEffect(() => {
    mounted.current = true;
    matchStatus().then((s) => s.running && follow(s)).catch(() => {});
    return () => { mounted.current = false; clearTimeout(timer.current); };
  }, [follow]);

  const score = (includeStale) => run('score', async () => follow(await startMatching(includeStale)));
  const search = () => run('search', async () => {
    setSummary(null);
    const { summary: found } = await discoverJobs();
    setSummary(found);
    await load();
    // Scoring is free here, so it simply happens. With the paid AI you decide when.
    if (!paidAi && found.some((r) => r.added)) follow(await startMatching(false));
  });

  const working = scoring?.running;
  const stale = jobs?.filter((j) => j.match?.stale).length ?? 0;
  const filtered = Object.entries(filters).some(([k, v]) => k !== 'sort' && v !== '');
  const change = (job) => setJobs((list) => list.map((j) => (j._id === job._id ? job : j)));

  return (
    <>
      <PageHeader title="Jobs"
        actions={(
          <>
            <Button kind="secondary" icon={adding ? 'close' : 'plus'} aria-expanded={adding} aria-controls="add-job" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add a job'}</Button>
            <Button icon="search" busy={busy === 'search'} busyLabel="Looking…" disabled={working} onClick={search}>Find new jobs</Button>
          </>
        )}>
        Each score shows how well the job fits your profile, from 0 to 100.
      </PageHeader>

      <div className="mb-5 space-y-3 empty:hidden">
        {adding && <div id="add-job" className="arrive"><Section title="Add a job you found yourself"><ImportJob onImported={load} /></Section></div>}
        <ErrorNote>{error}</ErrorNote>
        {summary && <SearchResult summary={summary} />}
        {working && <Notice title="Scoring jobs">{scoring.done} of {scoring.total} done</Notice>}
        {!working && scoring?.lastError && <ErrorNote>{plural(scoring.failed, 'job')} could not be scored: {scoring.lastError}</ErrorNote>}
        {!working && !busy && stats?.unmatched > 0 && (
          <Notice tone="todo" title={`${plural(stats.unmatched, 'job')} without a score`} action={<Button kind="secondary" onClick={() => score(false)}>Score them</Button>}>See how well they fit you.</Notice>
        )}
        {!working && !busy && stale > 0 && (
          <Notice tone="todo" title="Some scores are old" action={<Button kind="secondary" onClick={() => score(true)}>Update scores</Button>}>
            Your profile or preferences changed after {plural(stale, 'job was', 'jobs were')} scored.
          </Notice>
        )}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 rounded-2xl border border-line bg-card p-4 md:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
        <Field label="Search" className="col-span-2 md:col-span-1"><input type="search" className={input} placeholder="Title, company or place" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></Field>
        <Field label="Match">
          <select className={input} value={filters.minScore} onChange={(e) => set({ minScore: e.target.value })}>
            <option value="">Any</option><option value="80">Great (80+)</option><option value="65">Good (65+)</option><option value="45">Fair (45+)</option>
          </select>
        </Field>
        <Field label="Show">
          <select className={input} value={filters.show} onChange={(e) => set({ show: e.target.value })}>
            <option value="">All jobs</option><option value="none">Not started</option>
            {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
            <option value="hidden">Hidden jobs</option>
          </select>
        </Field>
        <Field label="Years asked for">
          <select className={input} value={filters.maxExperience} onChange={(e) => set({ maxExperience: e.target.value })}>
            <option value="">Any</option>{[1, 2, 3, 5, 8].map((n) => <option key={n} value={n}>Up to {n}</option>)}
          </select>
        </Field>
        <Field label="Order by">
          <select className={input} value={filters.sort} onChange={(e) => set({ sort: e.target.value })}>
            <option value="score">Best match</option><option value="posted">Newest posting</option><option value="newest">Last found</option>
          </select>
        </Field>
      </div>

      <ErrorNote action={<Button kind="secondary" onClick={load}>Try again</Button>}>{listError}</ErrorNote>
      {jobs === null ? !listError && <Loading /> : jobs.length === 0 ? (
        filtered
          ? <Empty icon="search" title="No jobs match these filters" action={<Button kind="secondary" onClick={() => setFilters(EMPTY)}>Clear filters</Button>} />
          : <Empty icon="search" title="No jobs yet" action={<Button busy={busy === 'search'} busyLabel="Looking…" onClick={search}>Find new jobs</Button>}>Look through the places turned on in Settings, or add a job you found yourself.</Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 text-soft">
            <p role="status">{jobs.length === LIMIT ? `The first ${LIMIT} jobs` : plural(jobs.length, 'job')}</p>
            {filtered && <button type="button" className={button.link} onClick={() => setFilters(EMPTY)}>Clear filters</button>}
          </div>
          <h2 className="sr-only">Results</h2>
          <div className="grid gap-4 xl:grid-cols-2">{jobs.map((j) => <JobCard key={j._id} job={j} onChanged={change} />)}</div>
        </>
      )}

      <details className="group mt-8 rounded-2xl border border-line bg-card">
        <summary className="flex min-h-14 items-center justify-between gap-3 px-5 font-bold sm:px-6">Search LinkedIn, Naukri or Indeed yourself<Icon name="down" className="transition-transform group-open:rotate-180" /></summary>
        <div className="border-t border-line p-5 sm:p-6"><JobSiteSearch /></div>
      </details>
    </>
  );
}
