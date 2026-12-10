import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CommandResult } from './types';
import { api } from './client';
import type { MockServer } from '../mock/server';

export type QueryState<T> =
  | { status: 'loading' }
  | { status: 'error'; code: string; message: string; retry: () => void }
  | { status: 'success'; data: T; refreshing: boolean };

/** Server revision; re-renders subscribers when any command changes server state. */
export function useServerVersion() {
  return useSyncExternalStore(
    (l) => api.subscribe(l),
    () => api.getVersion(),
  );
}

/**
 * Reads from the API. Shows `loading` only on the first load; later refreshes keep the
 * previous data on screen (no flicker) and set `refreshing`.
 */
export function useQuery<T>(run: (s: MockServer) => CommandResult<T>, deps: unknown[]): QueryState<T> {
  const version = useServerVersion();
  const [state, setState] = useState<QueryState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const runRef = useRef(run);
  useLayoutEffect(() => {
    runRef.current = run;
  });
  const depsKey = JSON.stringify(deps);
  const lastDeps = useRef(depsKey);

  useEffect(() => {
    let live = true;
    const depsChanged = lastDeps.current !== depsKey;
    lastDeps.current = depsKey;
    setState((prev) => (prev.status === 'success' && !depsChanged ? { ...prev, refreshing: true } : { status: 'loading' }));
    void api.query(runRef.current).then((r) => {
      if (!live) return;
      if (r.ok) setState({ status: 'success', data: r.value, refreshing: false });
      else setState({ status: 'error', code: r.code, message: r.message, retry: () => { setAttempt((a) => a + 1); } });
    });
    return () => {
      live = false;
    };
  }, [version, depsKey, attempt]);

  return state;
}

export interface CommandState {
  pending: boolean;
  error?: { code: string; message: string; field?: string | undefined } | undefined;
}

/**
 * Runs a command with one idempotency key per attempt. The key is kept until the command
 * resolves, so a double click cannot submit twice.
 */
export function useCommand() {
  const [state, setState] = useState<CommandState>({ pending: false });
  const inFlight = useRef(false);
  const run = useCallback(async <T,>(fn: (s: MockServer) => CommandResult<T>): Promise<CommandResult<T>> => {
    if (inFlight.current) return { ok: false, code: 'request.in_flight', message: 'Already saving.' };
    inFlight.current = true;
    setState({ pending: true });
    const r = await api.command(fn);
    inFlight.current = false;
    setState(r.ok ? { pending: false } : { pending: false, error: { code: r.code, message: r.message, field: r.field } });
    return r;
  }, []);
  const clear = useCallback(() => { setState({ pending: false }); }, []);
  return { ...state, run, clear };
}

/** Demo clock, read synchronously for display. */
export function useNow() {
  useServerVersion();
  return api.server.now;
}
