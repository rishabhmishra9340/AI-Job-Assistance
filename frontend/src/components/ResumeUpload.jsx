import { useRef, useState } from 'react';
import { uploadResume } from '../services/api.js';
import { Button, ErrorNote } from './ui.jsx';
import Icon from './Icon.jsx';
import { useAppInfo } from '../hooks/useAppInfo.js';
import { useAction } from '../hooks/useAction.js';

const MAX_BYTES = 5 * 1024 * 1024;

export default function ResumeUpload({ currentFile, onUploaded }) {
  const { online } = useAppInfo();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const { busy, error, run, setError } = useAction();

  function pick(f) {
    if (!f || busy) return;
    setFile(null);
    if (!/\.(pdf|docx)$/i.test(f.name)) return setError('Please choose a PDF or a Word file (.docx).');
    if (f.size > MAX_BYTES) return setError('That file is larger than 5 MB. Please choose a smaller one.');
    setError('');
    setFile(f);
  }
  const submit = () => run('upload', async () => {
    const profile = await uploadResume(file);
    setFile(null);
    onUploaded(profile);
  });

  return (
    <section className="rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
      <h2 className="text-lg font-bold">{currentFile ? 'Your resume file' : 'Add your resume'}</h2>
      <p className="mt-1 text-soft">
        {currentFile
          ? <>Now using <b className="break-all text-ink">{currentFile}</b>. A new file replaces the details below, but keeps your job preferences.</>
          : online ? 'It is saved in your account on this site, together with what is read from it. Whoever runs the site can access it.' : 'It is read on this computer and is not sent anywhere.'}
      </p>
      <label onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); }}
        className={`mt-4 flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-7 text-center focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-sun ${dragging ? 'border-pine bg-pine-tint' : 'border-field/70 hover:border-pine'}`}>
        <Icon name="file" size={26} className="mb-2 text-pine" />
        <span className="break-all font-semibold">{file ? file.name : 'Choose a file'}</span>
        <span className="text-sm text-soft">{file ? 'Click to choose another' : 'or drop it here. PDF or Word, up to 5 MB'}</span>
        <input ref={inputRef} type="file" accept=".pdf,.docx" className="sr-only" disabled={!!busy} onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
      </label>
      <p className="mt-3 text-sm text-soft">Word (.docx) is best: the app can then make a version of your resume for each job, in your own design.</p>
      <div className="mt-3 space-y-3">
        <ErrorNote>{error}</ErrorNote>
        <Button disabled={!file} busy={!!busy} busyLabel="Reading your resume…" onClick={submit}>{currentFile ? 'Replace my resume' : 'Read my resume'}</Button>
      </div>
    </section>
  );
}
