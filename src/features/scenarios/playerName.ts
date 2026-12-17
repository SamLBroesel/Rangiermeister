// Name für Szenario-Ranglisten: zuletzt eingegebener Name, nur auf diesem Gerät.
const storageKey = 'rangiermeister.playerName';
const defaultName = 'André';

export function lastPlayerName(): string {
  try {
    return localStorage.getItem(storageKey) ?? defaultName;
  } catch {
    return defaultName;
  }
}

export function rememberPlayerName(name: string): void {
  try {
    localStorage.setItem(storageKey, name.trim());
  } catch {
    // Ohne localStorage bleibt es beim Namen dieses Laufs.
  }
}
