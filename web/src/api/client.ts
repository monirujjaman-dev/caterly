import type { Actor, CommandResult, DbState, Instant } from './types';
import { createSeed, DEMO } from '../mock/seed';
import { MockServer } from '../mock/server';

/*
 * The one API client module. Today it talks to the in-browser MockServer; when the .NET API
 * exists, each call becomes a fetch with the same result shape (ProblemDetails `errorCode`
 * mapped to `code`). Commands carry idempotency keys and resolve after a short latency so
 * loading and in-flight states are real.
 */

const STORAGE_KEY = 'caterly.demo.v1';

export interface ApiClient {
  server: MockServer;
  version: number;
  latency: { query: number; command: number };
}

type Listener = () => void;

function load(): DbState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DbState;
      if (parsed.schema === 2) return parsed;
    }
  } catch {
    /* storage unavailable or corrupt: fall back to fresh demo data */
  }
  return createSeed();
}

class Client {
  server: MockServer;
  version = 0;
  latency = { query: 180, command: 420 };
  persist = true;
  private listeners = new Set<Listener>();
  /** A one-shot failure injected from the demo bar, to exercise error states. */
  private failNext = false;

  constructor(state?: DbState) {
    this.server = new MockServer(state ?? load());
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getVersion = () => this.version;

  private changed() {
    this.version += 1;
    if (this.persist) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.server.state));
      } catch {
        /* quota or private mode: the demo keeps working in memory */
      }
    }
    for (const l of this.listeners) l();
  }

  private wait(ms: number) {
    return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
  }

  async query<T>(run: (s: MockServer) => CommandResult<T>): Promise<CommandResult<T>> {
    await this.wait(this.latency.query);
    if (this.failNext) {
      this.failNext = false;
      return { ok: false, code: 'network.unavailable', message: 'The server could not be reached. Check your connection and try again.' };
    }
    return run(this.server);
  }

  async command<T>(run: (s: MockServer) => CommandResult<T>): Promise<CommandResult<T>> {
    await this.wait(this.latency.command);
    if (this.failNext) {
      this.failNext = false;
      return { ok: false, code: 'network.unavailable', message: 'The server could not be reached. Nothing was saved. Try again.' };
    }
    const r = run(this.server);
    this.changed();
    return r;
  }

  /* ---- demo controls (not part of the product API) ---- */

  setNow(at: Instant) {
    this.server.setNow(at);
    this.changed();
  }

  advance(ms: number) {
    this.setNow(this.server.now + ms);
  }

  failNextRequest() {
    this.failNext = true;
  }

  reset() {
    this.server = new MockServer(createSeed());
    this.server.setNow(DEMO.start);
    this.changed();
  }
}

export let api = new Client();

/** Tests swap in a fresh client with no latency and no persistence. */
export function installTestClient(state?: DbState) {
  api = new Client(state ?? createSeed());
  api.latency = { query: 0, command: 0 };
  api.persist = false;
  return api;
}

let keyCounter = 0;
export function newIdempotencyKey() {
  keyCounter += 1;
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${String(Date.now())}-${String(Math.random())}`;
  return `${rand}-${String(keyCounter)}`;
}

export type { Actor };
