// Abgleichsdienst: sichtbarer Status, manueller Abgleich, automatischer Abgleich (Start, alle
// 5 Minuten, wieder online, Rückkehr ins Fenster) mit Backoff nach Fehlern. Ohne Dropbox-
// Verbindung passiert nichts; lokale Daten sind immer nutzbar.
import { useSyncExternalStore } from 'react';
import { repository } from '../storage/instance';
import { DropboxError } from './dropbox/api';
import { describeDropboxError, dropboxClient, dropboxSession } from './dropbox/instance';
import { synchronize, type SyncResult } from './syncEngine';

const deviceKey = 'rangiermeister.deviceId';
const lastSyncKey = 'rangiermeister.lastSync';

export interface SyncState {
  status: 'idle' | 'syncing' | 'error';
  lastSyncAt: string | null;
  lastResult: SyncResult | null;
  message: string | null;
}

function deviceId(): string {
  let id = localStorage.getItem(deviceKey);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(deviceKey, id);
  }
  return id;
}

let state: SyncState = {
  status: 'idle',
  lastSyncAt: typeof localStorage === 'undefined' ? null : localStorage.getItem(lastSyncKey),
  lastResult: null,
  message: null,
};
const listeners = new Set<() => void>();

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

function connected(): boolean {
  return dropboxSession?.getState().status === 'connected';
}

let running: Promise<SyncResult | null> | null = null;
let failures = 0;
let nextAutoAt = 0;

/** Abgleich jetzt ausführen (ein Lauf gleichzeitig). */
export function syncNow(): Promise<SyncResult | null> {
  if (running) return running;
  if (!dropboxClient || !connected()) {
    setState({ status: 'error', message: 'Nicht mit Dropbox verbunden.' });
    return Promise.resolve(null);
  }
  const client = dropboxClient;
  setState({ status: 'syncing', message: null });
  running = synchronize(repository.db, client, deviceId())
    .then((result) => {
      const now = new Date().toISOString();
      localStorage.setItem(lastSyncKey, now);
      failures = 0;
      nextAutoAt = 0;
      setState({ status: 'idle', lastSyncAt: now, lastResult: result, message: null });
      return result;
    })
    .catch((error: unknown) => {
      failures++;
      const retryAfter =
        error instanceof DropboxError && error.retryAfterSeconds
          ? error.retryAfterSeconds * 1000
          : 0;
      const backoff = Math.min(30 * 60_000, 30_000 * 2 ** (failures - 1));
      nextAutoAt = Date.now() + Math.max(backoff, retryAfter);
      setState({ status: 'error', message: describeDropboxError(error) });
      return null;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

function autoSync() {
  if (!connected() || !navigator.onLine || Date.now() < nextAutoAt) return;
  void syncNow();
}

let started = false;

/** Automatischen Abgleich einrichten (einmal beim Start). */
export function startAutoSync(): void {
  if (started || !dropboxSession) return;
  started = true;
  window.addEventListener('online', autoSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') autoSync();
  });
  window.setInterval(autoSync, 5 * 60_000);
  dropboxSession.subscribe(() => {
    if (connected()) autoSync();
  });
  window.setTimeout(autoSync, 3_000);
}
