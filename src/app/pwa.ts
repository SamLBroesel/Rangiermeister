import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

// Übernommen aus GymTrack/Seedly: Updates werden angeboten, nicht still aktiviert.
let needRefresh = false;
const listeners = new Set<() => void>();
let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null;

function setNeedRefresh(value: boolean) {
  needRefresh = value;
  listeners.forEach((listener) => listener());
}

/** Registriert den Service Worker (nur im Build; im Dev-Server ist er deaktiviert). */
export function startPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh: () => setNeedRefresh(true),
    onRegisterError: (error: unknown) =>
      console.warn('Rangiermeister: Service Worker fehlgeschlagen', error),
  });
}

export function useNeedRefresh(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => needRefresh,
  );
}

export async function applyUpdate(): Promise<void> {
  await updateServiceWorker?.(true);
}

export function dismissUpdate(): void {
  setNeedRefresh(false);
}
