// The API answers { data } on success and { error: { message, code } } on failure.
// Callers get `data` back, or an Error whose message is safe to show (with .code and .status).
async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, options);
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Check that it is running, then try again.'), { code: 'NETWORK_ERROR' });
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (body?.error?.code === 'DEMO_ENDED') window.dispatchEvent(new Event('demo-ended'));
    const message = body?.error?.message || `Request failed (${res.status})`;
    throw Object.assign(new Error(message), { code: body?.error?.code, status: res.status });
  }
  return body?.data ?? null;
}

// The public demo: a private copy of sample data for each visitor
export const getDemo = () => request('/demo');
export const startDemo = () => request('/demo', { method: 'POST' });
export const leaveDemo = () => request('/demo', { method: 'DELETE' });

// The owner's own account on the public site
export const signIn = (password) => request('/session', json('POST', { password }));
export const signOut = () => request('/session', { method: 'DELETE' });

export const getProfile = () => request('/profile');

export function uploadResume(file) {
  const form = new FormData();
  form.append('resume', file);
  return request('/profile/resume', { method: 'POST', body: form });
}

export const saveProfile = (profile) =>
  request('/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });

const json = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body ?? {}),
});

export const savePreferences = (prefs) => request('/profile/preferences', json('PUT', prefs));
export const saveWriting = (writing) => request('/profile/writing', json('PUT', writing));
export const getWritingDefaults = () => request('/profile/writing/defaults');
export const getSearchSuggestions = () => request('/profile/search-suggestions');

// Dashboard + jobs
export const getStats = () => request('/dashboard/stats');
export const listJobs = (filters = {}) => {
  const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v !== undefined && v !== null));
  return request(`/jobs?${q}`);
};
export const getJob = (id) => request(`/jobs/${id}`);
export const discoverJobs = () => request('/jobs/discover', { method: 'POST' });
export const importJobUrl = (url) => request('/jobs/import-url', json('POST', { url }));
export const importJobText = (text, url) => request('/jobs/import-text', json('POST', { text, url }));
export const startMatching = (includeStale) => request('/jobs/match', json('POST', { includeStale }));
export const matchStatus = () => request('/jobs/match/status');
export const rematchJob = (id) => request(`/jobs/${id}/match`, { method: 'POST' });
export const setJobHidden = (id, hidden) => request(`/jobs/${id}`, json('PATCH', { hidden }));
// Creates the tracker entry (status Saved) or returns the existing one: used by Save Job and Prepare Application.
export const saveJobApplication = (jobId) => request(`/jobs/${jobId}/application`, { method: 'POST' });

// Applications
export const listApplications = (filters = {}) => request(`/applications?${new URLSearchParams(filters)}`);
export const getApplication = (id) => request(`/applications/${id}`);
export const updateApplication = (id, patch) => request(`/applications/${id}`, json('PATCH', patch));
export const deleteApplication = (id) => request(`/applications/${id}`, { method: 'DELETE' });
export const generatePackage = (id, customQuestions) => request(`/applications/${id}/generate`, json('POST', { customQuestions }));
export const answerQuestions = (id, questions) => request(`/applications/${id}/answers`, json('POST', { questions }));
export const tailorResume = (id) => request(`/applications/${id}/tailor-resume`, json('POST', {}));
export const updatePackage = (id, edits) => request(`/applications/${id}/package`, json('PUT', edits));
export const getReview = (id) => request(`/applications/${id}/review`);
export const approveApplication = (id, resumeVersion) => request(`/applications/${id}/approve`, json('POST', { confirm: true, resumeVersion }));
export const markApplied = (id, resumeVersion) => request(`/applications/${id}/applied`, json('POST', { confirm: true, resumeVersion }));
export const startFormAssist = (id) => request(`/applications/${id}/assist`, json('POST', { confirm: true }));

// Settings
export const getServerStatus = () => request('/settings/status');

// Manual job-site searches + the assistant browser
export const getSearchLinks = () => request('/search-links');
export const closeAssistantBrowser = () => request('/browser', { method: 'DELETE' });

// Tailored resume file: your own .docx, re-ordered for one job (same design)
export const getTailoredFile = (id) => request(`/applications/${id}/tailored-file`);
export const makeTailoredFile = (id, haveSkills) => request(`/applications/${id}/tailored-file`, json('POST', { haveSkills }));
export function uploadEditedResume(id, file) {
  const form = new FormData();
  form.append('resume', file);
  return request(`/applications/${id}/tailored-file/upload`, { method: 'POST', body: form });
}
export const removeTailoredFile = (id) => request(`/applications/${id}/tailored-file`, { method: 'DELETE' });
export const tailoredFileUrl = (id, format) => `/api/applications/${id}/tailored-file/download?format=${format}`;

// Apply queue
export const tailorQueue = () => request('/queue/tailor', { method: 'POST' });
export const getQueue = () => request('/queue');
export const addToQueue = (jobIds) => request('/queue', json('POST', { jobIds }));
export const addBestToQueue = (minScore, limit) => request('/queue/best', json('POST', { minScore, limit }));
export const answerQueueQuestion = (question, answer) => request('/queue/answer', json('POST', { question, answer }));
export const approveQueue = (itemIds) => request('/queue/approve', json('POST', { confirm: true, itemIds }));
export const openNextInQueue = () => request('/queue/next', json('POST', { confirm: true }));
export const queueItemStatus = (id) => request(`/queue/${id}`);
export const markQueueItemDone = (id) => request(`/queue/${id}/done`, json('POST', { confirm: true }));
export const skipQueueItem = (id) => request(`/queue/${id}/skip`, { method: 'POST' });
export const requeueItem = (id) => request(`/queue/${id}/requeue`, { method: 'POST' });
export const removeQueueItem = (id) => request(`/queue/${id}`, { method: 'DELETE' });
export const clearFinishedQueue = () => request('/queue/finished', { method: 'DELETE' });
