import mongoose from 'mongoose';

/** Starts the app on a free port against its own database. Settings must be set before anything is imported. */
export async function startApp(name, settings = {}) {
  Object.assign(process.env, { AI_MODE: 'free', DEMO_MODE: 'false', ...settings });
  const { default: app } = await import('../src/app.js');
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName: `test-${name}-${process.pid}` });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  /** One browser: keeps its own cookie. */
  function browser() {
    let cookie = '';
    const call = async (method, path, body, headers = {}) => {
      const isForm = body instanceof FormData;
      const res = await fetch(`${base}/api${path}`, {
        method,
        headers: { ...(cookie && { cookie }), ...(body && !isForm && { 'content-type': 'application/json' }), ...headers },
        body: isForm ? body : body && JSON.stringify(body),
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const json = /json/.test(res.headers.get('content-type') ?? '') ? await res.json() : null;
      return { status: res.status, data: json?.data, error: json?.error, res, setCookie: set };
    };
    call.cookie = () => cookie;
    return call;
  }
  const stop = async () => {
    server.closeAllConnections();
    server.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  };
  return { base, browser, stop };
}

export async function until(check, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    const value = await check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('Timed out waiting');
}

export const JOB_TEXT = `Full Stack Developer at Test Harbour
Location: Pune, India
Requirements
- 3-5 years of experience
- React and Node.js
- PostgreSQL
Responsibilities
- Build web apps that people enjoy using every day`;
