// Erzeugt aus ../branding verkleinerte Web-Ableitungen (WebP) nach public/assets.
// branding/ bleibt die einzige Quelle und wird nie verändert; public/assets ist gitignored.
// Hintergrund: Die Originale sind 1400 px breite PNGs (zusammen ca. 60 MB) und für eine
// offlinefähige PWA zu groß. Bereits erzeugte, aktuelle Dateien werden übersprungen.
import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const prototypeRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const brandingRoot = join(prototypeRoot, '..', 'branding');
const targetRoot = join(prototypeRoot, 'public', 'assets');

/** Ordner aus branding/ mit maximaler Breite und Höhe der Ableitung in Pixeln. */
// trim: transparente Ränder entfernen (Fahrzeuge und Logos haben bis zu 80 % Leerfläche).
// Funktionsicons werden nicht beschnitten, weil die Plaketten per CSS-Ausschnitt gezeigt werden.
const folders = [
  { folder: 'locomotives', width: 720, height: 480, trim: true },
  { folder: 'wagons', width: 720, height: 360, trim: true },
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
    return (
      statSync(target).mtimeMs >= statSync(source).mtimeMs &&
      statSync(target).mtimeMs >= statSync(fileURLToPath(import.meta.url)).mtimeMs
    );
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
    let image = sharp(source);
    if (folder === 'backgrounds' && file.startsWith('pergament')) {
      // Das Original hat einen ca. 11 px breiten hellen Rand, der als Streifen am Bildschirmrand
      // sichtbar wird. Rundum 16 px abschneiden, damit er in der Ableitung nicht mehr vorkommt.
      const { width: w, height: h } = await image.metadata();
      const inset = 16;
      image = sharp(await image.extract({ left: inset, top: inset, width: w - 2 * inset, height: h - 2 * inset }).toBuffer());
    }
    if (trim) image.trim({ threshold: 1 });
    await image
      .resize({ width, height, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, alphaQuality: 90 })
      .toFile(target);
    created += 1;
  }
}

// App-Icons unverändert übernehmen (bereits in Zielgröße).
mkdirSync(join(targetRoot, 'app-icons'), { recursive: true });
for (const file of readdirSync(join(brandingRoot, 'app-icons'))) {
  copyFileSync(join(brandingRoot, 'app-icons', file), join(targetRoot, 'app-icons', file));
}

console.log(`Assets: ${created} erzeugt, ${skipped} aktuell.`);
