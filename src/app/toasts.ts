// Kurze Rückmeldungen („Gespeichert“, Fehler). Ein kleiner Store ohne Kontext.
import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function notify(message: string, tone: Toast['tone'] = 'info'): void {
  const toast = { id: nextId++, message, tone };
  toasts = [...toasts.slice(-2), toast];
  emit();
  window.setTimeout(
    () => {
      toasts = toasts.filter((entry) => entry.id !== toast.id);
      emit();
    },
    tone === 'error' ? 8000 : 4000,
  );
}

export function notifyError(error: unknown): void {
  notify(error instanceof Error ? error.message : String(error), 'error');
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
  );
}
