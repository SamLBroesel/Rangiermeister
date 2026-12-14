// Fahrzeugbibliothek aus der Fahrzeugdatenbank des Anwenders (data/vehicles/Vehicles.xlsx).
// Die Excel-Datei ist die einzige Quelle: Dieses Skript liest sie (ohne Zusatzbibliothek, XLSX ist
// ein ZIP mit XML) und schreibt data/vehicles/vehicles.json. Ein Test prüft, dass beide
// übereinstimmen. Aufruf nach jeder Änderung der Excel-Datei: npm run vehicles
//
// Aufbau des Tabellenblatts: Abschnitt „Loks“ und Abschnitt „Waggons“, jeweils mit eigener
// Kopfzeile. Spalten werden über die Kopfzeile zugeordnet, nicht über die Position.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
export const vehicleDir = join(projectRoot, 'data', 'vehicles');

/** Dateien eines ZIP-Archivs (über das zentrale Verzeichnis). */
function unzip(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('Keine gültige XLSX-Datei (ZIP-Verzeichnis fehlt).');
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    const dataStart =
      local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(dataStart, dataStart + size);
    files.set(name, method === 8 ? inflateRawSync(raw) : Buffer.from(raw));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

const decode = (text) =>
  text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');

/** Zeilen des ersten Tabellenblatts als Arrays von Zellwerten (Text), Spalte A = Index 0. */
export function readSheetRows(xlsxPath) {
  const files = unzip(readFileSync(xlsxPath));
  const shared = [];
  const sharedXml = files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
  for (const [, item] of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    shared.push(decode([...item.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  }
  const sheet = files.get('xl/worksheets/sheet1.xml')?.toString('utf8');
  if (!sheet) throw new Error('Tabellenblatt 1 fehlt.');
  const rows = [];
  for (const [, body] of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cell of body.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const column = [...cell[1]].reduce((sum, ch) => sum * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const attributes = cell[2];
      const inner = cell[3] ?? '';
      const value = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      const inline = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)?.[1];
      const text = /t="s"/.test(attributes)
        ? (shared[Number(value)] ?? '')
        : inline !== undefined
          ? decode(inline)
          : value !== undefined
            ? decode(value)
            : '';
      row[column] = text.trim();
    }
    rows.push(Array.from(row, (entry) => entry ?? ''));
  }
  return rows;
}

/** Stabiler Name für Web-Ableitung und Vorlagen-ID: „BR362 DB.png“ → „br362-db“. */
export function vehicleImageName(fileName) {
  return fileName
    .normalize('NFC')
    .replace(/\.[^.]+$/, '')
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('Ä', 'Ae')
    .replaceAll('Ö', 'Oe')
    .replaceAll('Ü', 'Ue')
    .replaceAll('ß', 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Kupplungen der Fahrzeugdatenbank → Kupplungsarten der App (src/domain/fleet/vehicle.ts). */
const couplings = {
  digitalkupplung: 'digital',
  'nem + kurzkupplung': 'nem362',
  nem: 'nem',
  'märklin bügelkupplung': 'maerklinHook',
  'märklin kurzkupplung': 'maerklinShort',
};

const sections = { loks: 'locomotive', waggons: 'wagon', wagen: 'wagon' };

function yesNo(value, where) {
  const text = value.toLowerCase();
  if (text === 'ja') return true;
  if (text === 'nein' || text === '') return false;
  throw new Error(`${where}: „${value}“ ist weder ja noch nein.`);
}

/** Fahrzeuge aus den Tabellenzeilen; wirft bei unbekannten oder fehlenden Werten. */
export function parseVehicles(rows) {
  const vehicles = [];
  let kind = null;
  let header = null;
  for (const [index, row] of rows.entries()) {
    const line = index + 1;
    const first = (row[0] ?? '').trim();
    if (!row.some((cell) => cell)) continue;
    const section = sections[first.toLowerCase()];
    if (section && row.slice(1).every((cell) => !cell)) {
      kind = section;
      header = null;
      continue;
    }
    if (first === 'Bezeichnung') {
      header = new Map(row.map((name, column) => [name.trim(), column]).filter(([name]) => name));
      continue;
    }
    if (!kind || !header) throw new Error(`Zeile ${line}: Fahrzeug ohne Abschnitt oder Kopfzeile.`);
    const get = (name) => {
      const column = header.get(name);
      return column === undefined ? '' : (row[column] ?? '').trim();
    };
    const where = `Zeile ${line} (${first})`;
    const image = get('Bilddatei');
    if (!image) throw new Error(`${where}: Bilddatei fehlt.`);
    const couplingText = get('Kupplung');
    const coupling = couplings[couplingText.toLowerCase()];
    if (!coupling) throw new Error(`${where}: unbekannte Kupplung „${couplingText}“.`);
    const length = Number(get('Länge'));
    if (!Number.isInteger(length) || length < 20 || length > 1000) {
      throw new Error(`${where}: Länge „${get('Länge')}“ ist keine ganze Zahl in mm.`);
    }
    const axles = get('Achsen') ? Number(get('Achsen')) : null;
    if (axles !== null && (!Number.isInteger(axles) || axles < 1 || axles > 12)) {
      throw new Error(`${where}: Achsen „${get('Achsen')}“ ungültig.`);
    }
    const cargo = get('Ladung');
    vehicles.push({
      id: vehicleImageName(image),
      kind,
      name: first,
      number: get('Nummer'),
      operator: get('Bahngesellschaft'),
      manufacturer: get('Hersteller'),
      articleNumber: get('Artikelnummer'),
      axles,
      vehicleType: get('Bauart'),
      cargo: cargo.toLowerCase() === 'keine' ? '' : cargo,
      image: `data/vehicles/${image}`,
      lengthMm: length,
      coupling,
      sound: yesNo(get('Sound'), `${where}, Sound`),
      smoke: yesNo(get('Rauch'), `${where}, Rauch`),
      light: yesNo(get('Licht'), `${where}, Licht`),
      available: yesNo(get('Einsatzbereit'), `${where}, Einsatzbereit`),
    });
  }
  const ids = new Set();
  for (const vehicle of vehicles) {
    if (ids.has(vehicle.id)) throw new Error(`Bilddatei doppelt verwendet: ${vehicle.image}`);
    ids.add(vehicle.id);
  }
  return vehicles;
}

export function readVehicleLibrary() {
  return parseVehicles(readSheetRows(join(vehicleDir, 'Vehicles.xlsx')));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const vehicles = readVehicleLibrary();
  writeFileSync(join(vehicleDir, 'vehicles.json'), `${JSON.stringify(vehicles, null, 2)}\n`);
  const locos = vehicles.filter((vehicle) => vehicle.kind === 'locomotive').length;
  console.log(`Fahrzeugbibliothek: ${locos} Loks, ${vehicles.length - locos} Wagen.`);
}
