import { useEffect, useState } from 'react';

// Tiny hash router: "#/applications/123" -> { path: '/applications/123', parts: ['applications', '123'] }.
const read = () => {
  const path = window.location.hash.replace(/^#/, '') || '/';
  return { path, parts: path.split('/').filter(Boolean) };
};

export const navigate = (path) => {
  window.location.hash = path;
};

// A page with unsaved work asks before it is left. `guard` answers true (leave) or false (stay).
let guard = null;
export function useLeaveGuard(active, question) {
  useEffect(() => {
    if (!active) return undefined;
    guard = question;
    const onUnload = (e) => e.preventDefault(); // closing the tab: the browser asks in its own words
    window.addEventListener('beforeunload', onUnload);
    return () => {
      guard = null;
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [active, question]);
}

export function useHashRoute() {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    let shown = read().path;
    let asking = false;
    const show = () => {
      const next = read();
      shown = next.path;
      setRoute(next);
      window.scrollTo(0, 0);
    };
    const onChange = async () => {
      const wanted = read().path;
      if (wanted === shown) return;
      if (!guard) return show();
      window.history.replaceState(null, '', `#${shown}`); // stay until the question is answered
      if (asking) return;
      asking = true;
      const leave = await guard();
      asking = false;
      if (!leave) return;
      guard = null;
      window.history.replaceState(null, '', `#${wanted}`);
      show();
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
