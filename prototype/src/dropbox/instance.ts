// Anwendungsweite Dropbox-Verbindung (Einrichtung). Reine Anmeldung und Verbindungsprüfung –
// der eigentliche Abgleich der Spieldaten folgt mit dem Sync-Protokoll in Phase 7
// (docs/Architektur.md, docs/Entwicklungsphasen.md).
import { useSyncExternalStore } from 'react';
import { DropboxClient, DropboxError } from './api';
import {
  DropboxAuthError,
  DropboxSession,
  type DropboxAuthEvent,
  type DropboxAuthState,
} from './auth';
import { takeDropboxRedirect } from './redirect';

/** Datei im App-Ordner, mit der die Verbindungsprüfung Schreiben und Lesen testet. */
export const connectionTestPath = '/verbindungstest.json';

/** Rücksprungadresse: Verzeichnis der App (muss in der Dropbox-App eingetragen sein). */
export function redirectUri(location: Location = window.location): string {
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
}

const appKey = import.meta.env.VITE_DROPBOX_APP_KEY?.trim() ?? '';

/** null, wenn kein App-Key beim Build gesetzt ist: Dropbox ist dann nicht verfügbar. */
export const dropboxSession: DropboxSession | null = appKey
  ? new DropboxSession(appKey, redirectUri())
  : null;

export const dropboxClient: DropboxClient | null = dropboxSession
  ? new DropboxClient(dropboxSession)
  : null;

/** Verarbeitet einen gesicherten Rücksprung von der Dropbox-Anmeldung (einmal beim Start). */
export async function completePendingDropboxLogin(): Promise<void> {
  const redirect = takeDropboxRedirect();
  if (redirect && dropboxSession) await dropboxSession.completeLogin(redirect);
}

// Letztes Anmeldeereignis merken: der Rücksprung wird verarbeitet, bevor die Einstellungen
// sichtbar sind, und Fehler wie „Zugriff verweigert“ sollen dort trotzdem erscheinen.
let lastEvent: DropboxAuthEvent | null = null;
const eventListeners = new Set<() => void>();
dropboxSession?.onAuthEvent((event) => {
  lastEvent = event;
  eventListeners.forEach((listener) => listener());
});

function subscribeEvents(listener: () => void) {
  eventListeners.add(listener);
  return () => {
    eventListeners.delete(listener);
  };
}

export function useLastDropboxEvent(): DropboxAuthEvent | null {
  return useSyncExternalStore(subscribeEvents, () => lastEvent);
}

const disconnectedState: DropboxAuthState = { status: 'disconnected' };
const noopSubscribe = () => () => undefined;

export function useDropboxState(): DropboxAuthState {
  return useSyncExternalStore(
    dropboxSession?.subscribe ?? noopSubscribe,
    dropboxSession?.getState ?? (() => disconnectedState),
  );
}

export interface ConnectionTestResult {
  accountName: string;
  email: string;
  appFolderEntries: number;
}

/**
 * Prüft die Verbindung: Konto lesen, App-Ordner auflisten, Testdatei schreiben und zurücklesen.
 * Berührt nur die eigene Testdatei im App-Ordner.
 */
export async function testDropboxConnection(
  client: DropboxClient,
  now: () => string = () => new Date().toISOString(),
): Promise<ConnectionTestResult> {
  const account = await client.getCurrentAccount();
  const folder = await client.listFolder('');
  const marker = JSON.stringify({ app: 'Rangiermeister', geprueftAm: now() });
  await client.upload(connectionTestPath, marker, { '.tag': 'overwrite' });
  const { content } = await client.download(connectionTestPath);
  if (content !== marker) {
    throw new DropboxError('other', 0, 'Testdatei wurde nicht unverändert zurückgelesen');
  }
  return {
    accountName: account.name.display_name,
    email: account.email,
    appFolderEntries: folder.entries.length,
  };
}

/** Verständliche deutsche Meldung für Fehler aus Anmeldung und API. */
export function describeDropboxError(error: unknown): string {
  if (error instanceof DropboxAuthError) {
    if (error.code === 'invalid_grant') return 'Die Anmeldung ist abgelaufen. Bitte neu verbinden.';
    if (error.code === 'not_connected') return 'Nicht mit Dropbox verbunden.';
    if (error.code === 'network') return 'Dropbox ist nicht erreichbar (offline?).';
    return `Anmeldung fehlgeschlagen: ${error.message || error.code}`;
  }
  if (error instanceof DropboxError) {
    switch (error.kind) {
      case 'network':
        return 'Dropbox ist nicht erreichbar (offline?).';
      case 'auth':
        return 'Dropbox hat den Zugriff abgelehnt. Bitte neu verbinden.';
      case 'rate-limit':
        return 'Zu viele Anfragen. Bitte später erneut versuchen.';
      case 'endpoint':
      case 'bad-request':
        return `Dropbox meldet: ${error.summary}. Berechtigungen der Dropbox-App prüfen.`;
      default:
        return `Dropbox-Fehler: ${error.summary}`;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
