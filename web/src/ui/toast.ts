import { createContext, useContext } from 'react';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => undefined);

/** Toasts are for results with no on-screen origin; confirm in place where there is one. */
export function useToast() {
  return useContext(ToastContext);
}
