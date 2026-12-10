import { createContext, useContext } from 'react';
import type { Actor } from '../api/types';
import { PERSONAS } from '../mock/seed';

/*
 * Demo sign-in: pick a persona. In the product each user signs in individually (CMD-020) and
 * the server resolves tenant, account and permitted locations per request. The UI still only
 * renders what the role allows; the mock server enforces it.
 */
export type PersonaKey = keyof typeof PERSONAS;
export const PERSONA_STORAGE_KEY = 'caterly.persona';

export interface Session {
  personaKey: PersonaKey | null;
  actor: (Actor & { title: string; home: string }) | null;
  signIn: (k: PersonaKey) => void;
  signOut: () => void;
}

export const SessionContext = createContext<Session>({ personaKey: null, actor: null, signIn: () => {}, signOut: () => {} });

export function useSession() {
  return useContext(SessionContext);
}

/** The signed-in actor. Only call inside routes that require a session. */
export function useActor(): Actor & { title: string; home: string } {
  const { actor } = useContext(SessionContext);
  if (!actor) throw new Error('No session');
  return actor;
}
