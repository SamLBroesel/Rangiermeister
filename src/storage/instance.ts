// Eine Datenbank und ein Repository je Fenster. Öffnet ein anderes Fenster eine neuere Version,
// schließt dieses die Verbindung und bittet um Neuladen (Daten bleiben unverändert).
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { openDatabase } from './db';
import { Repository } from './repository';
import { SessionRepository } from './sessions';
import { GameRepository } from './game';
import { OrderRepository } from './orders';
import { ScenarioRepository } from './scenarios';
import { LayoutStateRepository } from './layoutStates';

const db = openDatabase();
export const repository = new Repository(db);

let outdated = false;
const outdatedListeners = new Set<() => void>();
db.on('versionchange', () => {
  db.close();
  outdated = true;
  outdatedListeners.forEach((listener) => listener());
  return false;
});

export function isDatabaseOutdated(): boolean {
  return outdated;
}

export function onDatabaseOutdated(listener: () => void): () => void {
  outdatedListeners.add(listener);
  return () => outdatedListeners.delete(listener);
}

/** Bittet den Browser, die lokalen Daten nicht bei Speichermangel zu löschen. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export type LiveResult<T> =
  { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: unknown };

/**
 * Beobachtet eine Dexie-Abfrage und liefert bei jeder Änderung der gelesenen Daten neu (auch aus
 * anderen Tabs). `key` beschreibt die Abhängigkeiten der Abfrage (wie in Seedly).
 */
export function useLiveQuery<T>(query: () => Promise<T>, key: string): LiveResult<T> {
  const [state, setState] = useState<{ key: string; result: LiveResult<T> } | null>(null);
  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (value) => setState({ key, result: { status: 'ready', value } }),
      error: (error: unknown) => setState({ key, result: { status: 'error', error } }),
    });
    return () => subscription.unsubscribe();
    // Die Abfrage wird über `key` identifiziert, nicht über die Funktionsreferenz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state.result : { status: 'loading' };
}

export const sessionRepository = new SessionRepository(repository.db);
export const orderRepository = new OrderRepository(repository.db);
export const gameRepository = new GameRepository(repository.db);
export const scenarioRepository = new ScenarioRepository(repository.db);
export const layoutStateRepository = new LayoutStateRepository(repository.db);
