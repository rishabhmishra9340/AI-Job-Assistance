const UA = 'ai-job-assistant/0.1 (personal job search tool)';

export async function getJson(url, { timeoutMs = 30000 } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw Object.assign(new Error(`${new URL(url).hostname} responded ${res.status}`), { httpStatus: res.status });
  return res.json();
}

export async function getHtml(url, { timeoutMs = 20000, maxBytes = 3_000_000 } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': `Mozilla/5.0 ${UA}`, Accept: 'text/html,application/xhtml+xml' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw Object.assign(new Error(`The page responded ${res.status}`), { status: 422 });
  const type = res.headers.get('content-type') || '';
  if (!/html|xml|text\/plain/i.test(type)) throw Object.assign(new Error(`Not a web page (${type})`), { status: 422 });
  const text = await res.text();
  return { html: text.length > maxBytes ? text.slice(0, maxBytes) : text, finalUrl: res.url };
}

export const toDate = (v) => {
  if (v === undefined || v === null || v === '') return undefined;
  const d = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};
