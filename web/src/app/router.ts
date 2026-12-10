import { useSyncExternalStore } from 'react';

/*
 * A minimal hash router. The app has no router dependency yet (adding one needs an ADR).
 * Routes look like `#/ops?date=2026-11-29&slot=…`.
 */

function read() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: new URLSearchParams(qs), raw };
}

let cached = read();
function subscribe(l: () => void) {
  const on = () => {
    cached = read();
    l();
  };
  window.addEventListener('hashchange', on);
  return () => { window.removeEventListener('hashchange', on); };
}

export function useRoute() {
  return useSyncExternalStore(subscribe, () => {
    const fresh = window.location.hash.replace(/^#/, '') || '/';
    if (fresh !== cached.raw) cached = read();
    return cached;
  });
}

export function href(path: string, query?: Record<string, string | undefined>  ) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v) q.set(k, v);
  const s = q.toString();
  return `#${path}${s ? `?${s}` : ''}`;
}

export function navigate(path: string, query?: Record<string, string | undefined>  , opts?: { replace?: boolean | undefined }) {
  const target = href(path, query);
  if (opts?.replace) window.history.replaceState(null, '', target);
  else window.location.hash = target.slice(1);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Updates one query parameter without adding a history entry. */
export function setQuery(key: string, value: string | undefined) {
  const { path, query } = read();
  const next: Record<string, string> = {};
  query.forEach((v, k) => {
    if (k !== key) next[k] = v;
  });
  if (value) next[key] = value;
  navigate(path, next, { replace: true });
}
