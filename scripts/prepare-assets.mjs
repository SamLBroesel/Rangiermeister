// Erzeugt aus branding/ verkleinerte Web-Ableitungen (WebP) nach public/assets.
// branding/ bleibt die einzige Quelle und wird nie verändert; public/assets ist gitignored.
// Hintergrund: Die Originale sind 1400 px breite PNGs (zusammen ca. 60 MB) und für eine
// offlinefähige PWA zu groß. Bereits erzeugte, aktuelle Dateien werden übersprungen.
import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { vehicleImageName } from './vehicle-library.mjs';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const brandingRoot = join(projectRoot, 'branding');
const targetRoot = join(projectRoot, 'public', 'assets');

/** Ordner aus branding/ mit maximaler Breite und Höhe der Ableitung in Pixeln. */
// trim: transparente Ränder entfernen (Fahrzeuge und Logos haben bis zu 80 % Leerfläche).
// Funktionsicons werden nicht beschnitten, weil die Plaketten per CSS-Ausschnitt gezeigt werden.
// Fahrzeugbilder kommen ausschließlich aus der Fahrzeugdatenbank (data/vehicles, siehe unten).
const folders = [
  { folder: 'locations', width: 295, height: 197, trim: false },
  { folder: 'icons', width: 320, height: 320, trim: false },
  { folder: 'logos', width: 800, height: 800, trim: true },
  { folder: 'backgrounds', width: 900, height: 900, trim: false },
];

/** Dateinamen ohne Umlaute und Großbuchstaben, damit URLs auf jedem Host stabil bleiben. */
export function toAssetName(fileName) {
  return parse(fileName.normalize('NFC'))
    .name.replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('Ä', 'ae')
    .replaceAll('Ö', 'oe')
    .replaceAll('Ü', 'ue')
    .replaceAll('ß', 'ss')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

function isCurrent(source, target) {
  try {
    return statSync(target).mtimeMs >= statSync(source).mtimeMs;
  } catch {
    return false;
  }
}

let created = 0;
let skipped = 0;
for (const { folder, width, height, trim } of folders) {
  const sourceDir = join(brandingRoot, folder);
  const targetDir = join(targetRoot, folder);
  mkdirSync(targetDir, { recursive: true });
  for (const file of readdirSync(sourceDir)) {
    const source = join(sourceDir, file);
    if (file.endsWith('.svg')) {
      copyFileSync(source, join(targetDir, file));
      continue;
    }
    if (!file.endsWith('.png')) continue;
    const target = join(targetDir, `${toAssetName(file)}.webp`);
    if (isCurrent(source, target)) {
      skipped += 1;
      continue;
    }
    const image = sharp(source);
    if (trim) image.trim({ threshold: 1 });
    await image
      .resize({ width, height, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, alphaQuality: 90 })
      .toFile(target);
    created += 1;
  }
}

// Zugeschnittene Einzelableitungen: transparente Ränder entfernt, damit CSS ohne Ausschnitt-
// Versätze auskommt (Schwierigkeitsplaketten, Vorderseite der Auftragskarten).
const extras = [
  { source: 'icons/leicht.png', target: 'icons/leicht-plakette.webp', width: 360, height: 160 },
  { source: 'icons/mittel.png', target: 'icons/mittel-plakette.webp', width: 360, height: 160 },
  { source: 'icons/schwer.png', target: 'icons/schwer-plakette.webp', width: 360, height: 160 },
  // Leere Messingplakette als Knopf „Einsetzen“ auf der Lokkarte.
  { source: 'icons/plakette.png', target: 'icons/plakette-knopf.webp', width: 360, height: 160 },
  {
    source: 'backgrounds/Kartenfront.png',
    target: 'backgrounds/kartenfront-karte.webp',
    width: 720,
    height: 1110,
  },
];
for (const { source: file, target: name, width, height } of extras) {
  const source = join(brandingRoot, file);
  const target = join(targetRoot, name);
  if (isCurrent(source, target)) {
    skipped += 1;
    continue;
  }
  await sharp(source)
    .trim({ threshold: 1 })
    .resize({ width, height, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85, alphaQuality: 90 })
    .toFile(target);
  created += 1;
}

// Fahrzeugbilder der Fahrzeugdatenbank: data/vehicles/<Datei>.png → assets/vehicles/<name>.webp.
const vehicleSource = join(projectRoot, 'data', 'vehicles');
const vehicleTarget = join(targetRoot, 'vehicles');
mkdirSync(vehicleTarget, { recursive: true });
for (const file of readdirSync(vehicleSource)) {
  if (!file.endsWith('.png')) continue;
  const source = join(vehicleSource, file);
  const target = join(vehicleTarget, `${vehicleImageName(file)}.webp`);
  if (isCurrent(source, target)) {
    skipped += 1;
    continue;
  }
  await sharp(source)
    .trim({ threshold: 1 })
    .resize({ width: 720, height: 480, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile(target);
  created += 1;
}

// App-Icons unverändert übernehmen (bereits in Zielgröße).
mkdirSync(join(targetRoot, 'app-icons'), { recursive: true });
for (const file of readdirSync(join(brandingRoot, 'app-icons'))) {
  copyFileSync(join(brandingRoot, 'app-icons', file), join(targetRoot, 'app-icons', file));
}

console.log(`Assets: ${created} erzeugt, ${skipped} aktuell.`);
