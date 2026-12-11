// URLs der aus branding/ erzeugten Web-Ableitungen (scripts/prepare-assets.mjs → public/assets).

export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}assets/${path}`;
}

/** Dateiname wie im Asset-Skript: ohne Umlaute, Großbuchstaben und Endung (Test sichert Gleichheit). */
export function toAssetName(fileName: string): string {
  const base = fileName.normalize('NFC').replace(/\.[^.]+$/, '');
  return base
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('Ä', 'ae')
    .replaceAll('Ö', 'oe')
    .replaceAll('Ü', 'ue')
    .replaceAll('ß', 'ss')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

/** Mitgelieferte Grafik (Pfad unter branding/, z. B. „branding/wagons/gedeckt.png“) als Web-URL. */
export function brandingImageUrl(brandingPath: string): string {
  const match = /^branding\/([\w-]+)\/(.+)$/.exec(brandingPath);
  if (!match) throw new Error(`Kein Pfad unter branding/: ${brandingPath}`);
  const [, folder, file] = match;
  return assetUrl(`${folder}/${toAssetName(file ?? '')}.webp`);
}

/**
 * Grafiken, deren Freistellung bei der Alpha-Prüfung (Phase 0) durchgefallen ist: Der Hintergrund
 * enthält ein eingebranntes Schachbrettmuster statt Transparenz. Sie werden gekennzeichnet gezeigt.
 */
export const imageIssues: Readonly<Record<string, string>> = {
  'branding/locomotives/g6.png': 'Freistellung fehlerhaft (Schachbrettmuster im Bild)',
  'branding/wagons/bp-kessel.png': 'Freistellung fehlerhaft (Schachbrettmuster im Bild)',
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

/** Mitgelieferte Standortgrafiken (branding/locations); ein Test prüft, dass alle Dateien existieren. */
export const locationImages: readonly { key: string; label: string; file: string }[] = [
  { key: 'gueterschuppen', label: 'Güterschuppen', file: 'Güterschuppen.png' },
  { key: 'lokschuppen', label: 'Lokschuppen', file: 'Lokschuppen.png' },
  { key: 'oberes-tanklager', label: 'Oberes Tanklager', file: 'OberesTanklager.png' },
  { key: 'unteres-tanklager', label: 'Unteres Tanklager', file: 'UnteresTanklager.png' },
  { key: 'schuettgutterminal', label: 'Schüttgutterminal', file: 'Schüttgutterminal.png' },
  {
    key: 'stueckgutterminal-gleis1',
    label: 'Stückgutterminal Gleis 1',
    file: 'StückgutterminalGleis1.png',
  },
  {
    key: 'stueckgutterminal-gleis2',
    label: 'Stückgutterminal Gleis 2',
    file: 'StückgutterminalGleis2.png',
  },
  { key: 'uebergabegleis', label: 'Übergabegleis', file: 'Übergabegleis.png' },
];

export function locationImageUrl(key: string): string {
  return assetUrl(`locations/${key}.webp`);
}
