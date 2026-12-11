// URLs der aus branding/ erzeugten Web-Ableitungen (scripts/prepare-assets.mjs → public/assets).

export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}assets/${path}`;
}

/**
 * Grafiken, deren Freistellung bei der Alpha-Prüfung in Phase 0 durchgefallen ist: Der Hintergrund
 * enthält ein eingebranntes Schachbrettmuster statt Transparenz (Eckpixel deckend). Sie werden
 * unverändert gezeigt und gekennzeichnet, bis eine korrigierte Grafik vorliegt.
 */
export const imageIssues: Readonly<Record<string, string>> = {
  'locomotives/g6.webp': 'Freistellung fehlerhaft (Schachbrettmuster im Bild)',
  'wagons/bp-kessel.webp': 'Freistellung fehlerhaft (Schachbrettmuster im Bild)',
};

/** SVG-Funktionsicons aus branding/icons (currentColor, per CSS-Maske eingefärbt). */
export type IconName =
  | 'check'
  | 'close'
  | 'cloud'
  | 'edit'
  | 'export'
  | 'help'
  | 'history'
  | 'light'
  | 'location'
  | 'moon'
  | 'negative'
  | 'order'
  | 'pause'
  | 'play'
  | 'position'
  | 'positive'
  | 'settings'
  | 'smoke'
  | 'sound'
  | 'switch'
  | 'train'
  | 'undo'
  | 'users'
  | 'wagon';

export function iconUrl(name: IconName): string {
  return assetUrl(`icons/${name}.svg`);
}
