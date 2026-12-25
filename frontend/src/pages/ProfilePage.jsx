import ResumeUpload from '../components/ResumeUpload.jsx';
import ProfileEditor from '../components/ProfileEditor.jsx';
import { Notice, PageHeader } from '../components/ui.jsx';
import { useAppInfo } from '../hooks/useAppInfo.js';

export default function ProfilePage({ profile, onProfile }) {
  const { demo } = useAppInfo();
  return (
    <>
      <PageHeader title="My profile">Scores, cover letters and answers use only what is written here. Please check that it is right.</PageHeader>
      <div className="space-y-6">
        {demo ? <Notice title="Resume upload is off in the demo">The details below were read from a sample Word resume. You can still change them all.</Notice>
          : <ResumeUpload currentFile={profile.resume?.fileName} onUploaded={onProfile} />}
        {/* Re-created only when a new resume replaces the fields, not after each save (keeps the "Saved" message). */}
        <ProfileEditor key={`${profile._id}-${profile.resume?.uploadedAt}`} profile={profile} onSaved={onProfile} />
      </div>
    </>
  );
}
