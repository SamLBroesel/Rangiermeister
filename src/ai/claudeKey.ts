// API-Key für Claude: nur auf diesem Gerät im localStorage (wie das Dropbox-Refresh-Token). Er
// wird weder synchronisiert noch in Sicherungen geschrieben; der Browser ist kein sicherer
// Geheimnisspeicher, daher einen eigenen Key mit Ausgabenlimit verwenden.
import { useSyncExternalStore } from 'react';

const storageKey = 'rangiermeister.claude.apiKey';
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(storageKey) ?? '';
  } catch {
    return '';
  }
}

export function claudeApiKey(): string {
  return read();
}

export function setClaudeApiKey(value: string): void {
  const trimmed = value.trim();
  if (trimmed) localStorage.setItem(storageKey, trimmed);
  else localStorage.removeItem(storageKey);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useClaudeApiKey(): string {
  return useSyncExternalStore(subscribe, read, () => '');
}

/** Für die Anzeige: nur Anfang und Ende. */
export function maskKey(key: string): string {
  return key.length <= 12 ? '••••' : `${key.slice(0, 7)}…${key.slice(-4)}`;
}
