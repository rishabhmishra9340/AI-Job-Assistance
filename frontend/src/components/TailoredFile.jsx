import { useRef, useState } from 'react';
import { makeTailoredFile, tailoredFileUrl, uploadEditedResume, removeTailoredFile } from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { button, Choices } from './form.jsx';
import { Button, Chips, ErrorNote, Notice, confirmAction, plural } from './ui.jsx';
import Icon from './Icon.jsx';

const names = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

function FileButton({ label, accept, kind = 'quiet', busy, disabled, onFile }) {
  const ref = useRef(null);
  return (
    <label className={`${button[kind]} cursor-pointer focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-sun ${disabled ? 'opacity-50' : ''}`}>
      {busy && <Icon name="spinner" size={16} />}{busy ? 'Uploading…' : label}
      <input ref={ref} type="file" accept={accept} className="sr-only" disabled={disabled} onChange={async (e) => {
        const file = e.target.files?.[0];
        if (file) await onFile(file);
        if (ref.current) ref.current.value = '';
      }} />
    </label>
  );
}

/** How many of the job's skills the resume shows. */
function Coverage({ matched, missing }) {
  const total = matched.length + missing.length;
  return (
    <div>
      <p className="font-semibold">Your resume shows {matched.length} of the {plural(total, 'skill')} this job asks for</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true"><div className="h-full rounded-full bg-leaf" style={{ width: `${(matched.length / total) * 100}%` }} /></div>
    </div>
  );
}

/**
 * The resume sent for ONE application, without touching the profile resume:
 * - a tailored copy of the user's own Word resume (same design, only the order changes, plus skills the user says they have), or
 * - the user's own edited file (e.g. that copy after changing it in Word), uploaded for this job only.
 * `info` comes from GET /applications/:id/tailored-file; `onChanged` gets the new info.
 */
export default function TailoredFile({ appId, info, locked, onChanged }) {
  const { demo } = useAppInfo();
  const { busy, error, run } = useAction();
  const [picked, setPicked] = useState([]);
  if (!info) return null;

  const matched = info.matched ?? [];
  const missing = info.missing ?? [];
  const added = info.added ?? [];
  const chosen = picked.filter((s) => missing.includes(s));
  // Skills can be written into a Word file: the one for this job, or the normal resume when there is none yet.
  const canAdd = !locked && (info.exists ? info.hasDocx : info.canMake);
  const canUpload = !locked && !demo;

  const make = async () => {
    if (info.custom && !(await confirmAction({ title: 'Replace the file for this job?', body: 'The file you uploaded for this job is replaced with a new copy of your Word resume from My profile.', yes: 'Replace it', danger: true }))) return;
    run('make', async () => onChanged(await makeTailoredFile(appId)));
  };
  const add = () => run('add', async () => { await onChanged(await makeTailoredFile(appId, chosen)); setPicked([]); });
  const upload = (file) => run('upload', async () => onChanged(await uploadEditedResume(appId, file)));
  const useOriginal = async () => {
    if (await confirmAction({ title: 'Use your normal resume?', body: 'The version made for this job is deleted. Your normal resume is sent instead.', yes: 'Use normal resume' })) {
      run('remove', async () => onChanged(await removeTailoredFile(appId)));
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-soft">
        {info.custom ? <>Your own file <b className="break-all text-ink">{info.fileName}</b> is used for this job only.</>
          : info.exists ? 'This job gets its own copy of your resume. Your own words and design; the parts it asks about come first.'
          : 'Your normal resume is sent for this job.'}
      </p>
      {info.exists && !info.fresh && <Notice tone="todo" title="Your resume changed">This copy was made from an older file. Make it again to use the new one.</Notice>}
      {added.length > 0 && (
        <Notice tone="good" title={`${names(added.map((a) => a.skill))} ${added.length > 1 ? 'are' : 'is'} now in this resume`}>
          <ul>{added.map((a) => <li key={a.skill}>{a.skill}: at the end of {a.line ? <>the <b>{a.line}</b> line</> : 'your skills list'}, under Skills.</li>)}</ul>
        </Notice>
      )}
      {matched.length + missing.length > 0 && <Coverage matched={matched} missing={missing} />}
      {matched.length > 0 && <div><h3 className="mb-2 text-sm font-semibold">Already in it</h3><Chips items={matched} tone="bg-leaf-tint text-leaf" /></div>}

      {missing.length > 0 && !canAdd && <div><h3 className="mb-2 text-sm font-semibold">Missing</h3><Chips items={missing} tone="bg-rust-tint text-rust" /></div>}
      {missing.length > 0 && canAdd && (
        <div className="space-y-4 rounded-xl border border-line bg-page/60 p-4">
          <Choices many label="Missing: tick the ones you know" options={missing.map((s) => [s, s])} value={chosen} onChange={setPicked} disabled={!!busy}
            hint="Tick only what you have really used. You can be asked about it in an interview." />
          <Button icon="plus" busy={busy === 'add'} busyLabel="Adding…" disabled={!!busy || !chosen.length} onClick={add}>
            {chosen.length ? `Add ${names(chosen)} to my resume` : 'Add to my resume'}
          </Button>
        </div>
      )}
      {missing.length > 0 && !canAdd && !locked && (
        <div className="space-y-3 rounded-xl border border-line bg-page/60 p-4">
          <div>
            <p className="font-semibold">To add a missing skill, use a Word file</p>
            <p className="mt-1 text-sm text-soft">
              {info.canMake ? 'A PDF cannot be changed here. Your resume on My profile is a Word file, so the app can make a copy of that one.'
                : 'A PDF cannot be changed here. In Google Docs choose File, Download, Microsoft Word (.docx). Upload that file, then tick the skills to add.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {info.canMake ? <Button busy={busy === 'make'} busyLabel="Making it…" disabled={!!busy} onClick={make}>Use my Word resume</Button>
              : canUpload && <FileButton kind="primary" label="Upload Word file" accept=".docx" busy={busy === 'upload'} disabled={!!busy} onFile={upload} />}
            {!info.canMake && <p className="text-sm text-soft">For every job at once, upload it on <a className={button.link} href="#/profile">My profile</a>.</p>}
          </div>
        </div>
      )}

      {info.exists && !info.custom && (
        <details className="group">
          <summary className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-pine">What was changed<Icon name="down" size={15} className="transition-transform group-open:rotate-180" /></summary>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{info.changes.map((c) => <li key={c}>{c}</li>)}</ul>
        </details>
      )}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          {info.hasDocx && <a className={button[added.length ? 'primary' : 'secondary']} href={tailoredFileUrl(appId, 'docx')} download>Download Word file</a>}
          {info.hasPdf && <a className={button.secondary} href={tailoredFileUrl(appId, 'pdf')} download>Download PDF</a>}
          {!locked && !info.exists && info.canMake && <Button kind="secondary" busy={busy === 'make'} busyLabel="Making it…" disabled={!!busy} onClick={make}>Make a version for this job</Button>}
          {canUpload && <FileButton label={info.custom ? 'Upload a newer file' : 'Use my own file instead'} accept=".pdf,.docx" busy={busy === 'upload'} disabled={!!busy} onFile={upload} />}
          {info.exists && !locked && <Button kind="quiet" busy={busy === 'remove'} disabled={!!busy} onClick={useOriginal}>Use my normal resume</Button>}
          {!locked && info.exists && info.canMake && <Button kind="quiet" busy={busy === 'make'} busyLabel="Making it…" disabled={!!busy} onClick={make}>Make it again</Button>}
        </div>
        {info.hasDocx && !info.hasPdf && <p className="mt-2 text-sm text-soft">Need a PDF? Open the file in Word or Google Docs and save it as PDF.</p>}
        {!info.exists && info.canMake && <p className="mt-2 text-sm text-soft">A version for this job puts the parts it asks about first. Your words and design stay the same.</p>}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
