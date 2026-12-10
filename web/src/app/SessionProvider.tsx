import { useState, type ReactNode } from 'react';
import { PERSONAS } from '../mock/seed';
import { PERSONA_STORAGE_KEY, SessionContext, type PersonaKey } from './session';

function isPersona(k: string | null): k is PersonaKey {
  return !!k && k in PERSONAS;
}

/** Demo deep links: `#/ops?as=operator` opens the page as that persona. */
function readKey(): PersonaKey | null {
  const fromLink = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('as');
  if (isPersona(fromLink)) {
    try { localStorage.setItem(PERSONA_STORAGE_KEY, fromLink); } catch { /* in-memory only */ }
    return fromLink;
  }
  try {
    const k = localStorage.getItem(PERSONA_STORAGE_KEY);
    return k && k in PERSONAS ? (k as PersonaKey) : null;
  } catch {
    return null;
  }
}

export function SessionProvider({ children, initial }: { children: ReactNode; initial?: PersonaKey | null | undefined }) {
  const [personaKey, setKey] = useState<PersonaKey | null>(initial !== undefined ? initial : readKey);
  const signIn = (k: PersonaKey) => {
    setKey(k);
    try { localStorage.setItem(PERSONA_STORAGE_KEY, k); } catch { /* in-memory only */ }
  };
  const signOut = () => {
    setKey(null);
    try { localStorage.removeItem(PERSONA_STORAGE_KEY); } catch { /* in-memory only */ }
  };
  return (
    <SessionContext.Provider value={{ personaKey, actor: personaKey ? PERSONAS[personaKey] : null, signIn, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}
