import { useRef } from 'react';
import { makeTailoredFile, tailoredFileUrl, uploadEditedResume, removeTailoredFile } from '../services/api.js';
import { useAction } from '../hooks/useAction.js';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { button } from './form.jsx';
import { Button, Chips, ErrorNote, Notice, confirmAction } from './ui.jsx';
import Icon from './Icon.jsx';

/**
 * The resume sent for ONE application, without touching the profile resume:
 * - a tailored copy of the user's own Word resume (same design, only the order changes, plus skills the user says they have), or
 * - the user's own edited file (e.g. that copy after changing it in Word), uploaded for this job only.
 * `info` comes from GET /applications/:id/tailored-file; `onChanged` gets the new info.
 */
export default function TailoredFile({ appId, info, locked, onChanged }) {
  const { demo } = useAppInfo();
  const { busy, error, run } = useAction();
  const fileRef = useRef(null);
  if (!info) return null;

  const tailor = async () => {
    if (info.custom && !(await confirmAction({ title: 'Replace your edited file?', body: 'The file you uploaded for this job is replaced with a new copy of your resume.', yes: 'Replace it', danger: true }))) return;
    run('tailor', async () => onChanged(await makeTailoredFile(appId)));
  };
  const upload = async (file) => {
    if (file) await run('upload', async () => onChanged(await uploadEditedResume(appId, file)));
    if (fileRef.current) fileRef.current.value = '';
  };
  const useOriginal = async () => {
    if (await confirmAction({ title: 'Use your normal resume?', body: 'The version made for this job is deleted. Your normal resume is sent instead.', yes: 'Use normal resume' })) {
      run('remove', async () => onChanged(await removeTailoredFile(appId)));
    }
  };
  const addSkill = async (skill) => {
    if (await confirmAction({ title: `Do you know ${skill}?`, body: `${skill} is added to the skills in this resume and to your profile. You can be asked about it in an interview, so only add what you have really used.`, yes: `Yes, add ${skill}` })) {
      run(`add ${skill}`, async () => onChanged(await makeTailoredFile(appId, [skill])));
    }
  };
  const canAdd = !locked && info.hasDocx && info.missing?.length > 0;
  const canTailor = !locked && info.canMake;
  const canUpload = !locked && !demo;

  return (
    <div className="space-y-4">
      <p className="text-soft">
        {info.custom ? <>Your own file <b className="break-all text-ink">{info.fileName}</b> is used for this job only.</>
          : info.exists ? 'This job gets its own copy of your resume. Your own words and design; the parts it asks about come first.'
          : info.canMake ? 'The app can make a copy of your Word resume with the parts this job asks about first. Your words and design stay the same.'
          : 'Your normal resume is sent. To get a version for each job, add your resume as a Word file (.docx) on My profile.'}
      </p>
      {info.exists && !info.fresh && <Notice tone="todo" title="Your resume changed">This copy was made from an older file. Make it again to use the new one.</Notice>}
      {info.exists && (
        <div className="grid gap-5 sm:grid-cols-2">
          <div><h3 className="mb-2 text-sm font-semibold">It shows</h3><Chips items={info.matched} tone="bg-leaf-tint text-leaf" /></div>
          <div><h3 className="mb-2 text-sm font-semibold">Asked for, but not in it</h3>{canAdd ? (
            <>
              <ul className="flex flex-wrap gap-2">
                {info.missing.map((s) => (
                  <li key={s}>
                    <button type="button" aria-label={`Add ${s}`} disabled={!!busy} onClick={() => addSkill(s)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md bg-rust-tint px-2.5 text-sm font-medium text-rust hover:underline disabled:opacity-50">
                      <Icon name={busy === `add ${s}` ? 'spinner' : 'plus'} size={14} />{s}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-soft">Do you know one of these? Click it to add it to this resume. The app never adds a skill by itself.</p>
            </>
          ) : <Chips items={info.missing} tone="bg-rust-tint text-rust" empty="Nothing is missing" />}
            {!locked && !info.hasDocx && info.missing?.length > 0 && <p className="mt-2 text-sm text-soft">Skills can only be added to a Word file. Add them in your own file, then upload it again.</p>}
          </div>
          {!info.custom && (
            <details className="group sm:col-span-2">
              <summary className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-pine">What was changed<Icon name="down" size={15} className="transition-transform group-open:rotate-180" /></summary>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{info.changes.map((c) => <li key={c}>{c}</li>)}</ul>
            </details>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canTailor && <Button kind={info.exists ? 'quiet' : 'secondary'} className={info.exists ? 'order-last' : ''} busy={busy === 'tailor'} busyLabel="Making it…" disabled={!!busy} onClick={tailor}>{info.exists ? 'Make it again' : 'Make a version for this job'}</Button>}
        {info.hasDocx && <a className={button.secondary} href={tailoredFileUrl(appId, 'docx')} download>Download Word file</a>}
        {info.hasPdf && <a className={button.secondary} href={tailoredFileUrl(appId, 'pdf')} download>Download PDF</a>}
        {canUpload && (
          <label className={`${button.quiet} focus-within:outline-3 focus-within:outline-sun`}>
            {busy === 'upload' ? 'Uploading…' : info.custom ? 'Upload a newer file' : 'Use my own file instead'}
            <input ref={fileRef} type="file" accept=".pdf,.docx" className="sr-only" disabled={!!busy} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        )}
        {info.exists && !locked && <Button kind="quiet" busy={busy === 'remove'} disabled={!!busy} onClick={useOriginal}>Use my normal resume</Button>}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
