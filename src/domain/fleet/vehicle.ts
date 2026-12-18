// Fuhrpark (docs/Datenmodell.md): Vorlagen beschreiben ein Fahrzeugmodell, eigene Fahrzeuge sind
// konkrete Exemplare mit gemessener Länge und Ausstattung. Längen ganzzahlig in mm.
import { z } from 'zod';
import type { EntityMeta } from '../entity';

export const vehicleSchemaVersion = 1;
export const templateSchemaVersion = 1;

export type VehicleKind = 'locomotive' | 'wagon';

/**
 * Bildquelle: mitgeliefertes Fahrzeugbild (Pfad unter data/vehicles/, aus der Fahrzeugdatenbank)
 * oder eigenes Bild aus der Datenbank. Ältere Einträge können noch auf branding/ zeigen; diese
 * Grafiken werden nicht mehr ausgeliefert und erscheinen als „Kein Bild“.
 */
export type ImageRef =
  { kind: 'library'; path: string } | { kind: 'asset'; assetId: string } | null;

export const couplingTypes = [
  'nem362',
  'nem',
  'digital',
  'maerklinHook',
  'maerklinShort',
  'relex',
  'telex',
  'claw',
  'other',
] as const;
export type CouplingType = (typeof couplingTypes)[number];

/** Kupplungsarten; nem362, nem, digital, maerklinHook und maerklinShort aus der Fahrzeugdatenbank. */
export const couplingLabels: Record<CouplingType, string> = {
  nem362: 'NEM + Kurzkupplung (NEM 362)',
  nem: 'NEM-Kupplung',
  digital: 'Digitalkupplung (fernbedienbar)',
  maerklinHook: 'Märklin-Bügelkupplung',
  maerklinShort: 'Märklin-Kurzkupplung',
  relex: 'Relex-Kupplung',
  telex: 'Telex (fernbedienbar)',
  claw: 'Klauenkupplung',
  other: 'Sonstige',
};

/**
 * Kupplung digital schaltbar? Gespeicherte Fahrzeuge, Betriebstage und Szenarien von vor dem
 * 18.12.2026 kennen das Feld nicht; dort gilt wie bisher eine fernbedienbare Kupplungsart
 * (Digital oder Telex).
 */
export function hasDigitalCoupling(vehicle: {
  digitalCoupling?: boolean;
  coupling: CouplingType;
}): boolean {
  return (
    vehicle.digitalCoupling ?? (vehicle.coupling === 'digital' || vehicle.coupling === 'telex')
  );
}

/** Bauarten als Vorschläge; eigene Werte sind erlaubt. */
export const wagonTypeSuggestions = [
  'Gedeckt',
  'Offen',
  'Kessel',
  'Schüttgut',
  'Flach',
  'Planen',
  'Autotransport',
  'Bauzug',
] as const;

export const locomotiveTypeSuggestions = [
  'Diesel-Rangierlok',
  'Dampf-Tenderlok',
  'Elektrolok',
  'Kleinlok',
] as const;

export interface VehicleData {
  kind: VehicleKind;
  name: string;
  /** Betriebsnummer oder eigene Kennung, frei. */
  number: string;
  /** Bahngesellschaft/Beschriftung, frei. */
  operator: string;
  /** Hersteller (z. B. Märklin, Roco), frei. */
  manufacturer: string;
  /** Artikelnummer des Herstellers, frei. */
  articleNumber: string;
  axles: number | null;
  /** Baujahr des Vorbilds (Loks), für Oldtimer-Treffen und Modernisierung; fehlt = unbekannt. */
  buildYear: number | null;
  vehicleType: string;
  cargo: string;
  image: ImageRef;
  measuredLengthMm: number | null;
  /** Kupplungsbauart; sagt nichts darüber, ob sie digital schaltbar ist (siehe digitalCoupling). */
  coupling: CouplingType;
  light: boolean;
  sound: boolean;
  smoke: boolean;
  /** Kupplung digital schaltbar (eigener Schalter seit 18.12.2026, unabhängig von coupling). */
  digitalCoupling: boolean;
  available: boolean;
  notes: string;
}

export interface Vehicle extends EntityMeta, Omit<VehicleData, 'digitalCoupling'> {
  /** Fehlt bei Fahrzeugen von vor dem 18.12.2026; immer über hasDigitalCoupling lesen. */
  digitalCoupling?: boolean;
  templateId: string | null;
}

export interface TemplateData {
  kind: VehicleKind;
  name: string;
  axles: number | null;
  vehicleType: string;
  cargo: string;
  image: ImageRef;
  nominalLengthMm: number | null;
}

/** Eigene Vorlage (gespeichert). Mitgelieferte Vorlagen: library/vehicleLibrary.ts. */
export interface OwnTemplate extends EntityMeta, TemplateData {}

export interface TemplateView extends TemplateData {
  id: string;
  builtIn: boolean;
  /** Mitgelieferte Daten ohne Länge sind nicht vermessen. */
  requiresVerification: boolean;
  /** Vollständiger Datensatz aus der Fahrzeugdatenbank (Bibliothek); wird so übernommen. */
  vehicle?: VehicleData;
}

const lengthSchema = z
  .number()
  .int('Längen ganzzahlig in mm angeben')
  .min(20, 'Länge unter 20 mm ist unplausibel')
  .max(1000, 'Länge über 1000 mm ist unplausibel')
  .nullable();

const imageRefSchema = z
  .union([
    z.object({
      kind: z.literal('library'),
      path: z.string().regex(/^(branding\/[\w/.-]+|data\/vehicles\/[^/\\]+)\.png$/),
    }),
    z.object({ kind: z.literal('asset'), assetId: z.string().min(1) }),
  ])
  .nullable();

export const vehicleDataSchema = z.object({
  kind: z.enum(['locomotive', 'wagon']),
  name: z.string().trim().min(1, 'Bezeichnung fehlt').max(80),
  number: z.string().trim().max(40),
  operator: z.string().trim().max(40),
  manufacturer: z.string().trim().max(60),
  articleNumber: z.string().trim().max(40),
  axles: z.number().int().min(1).max(12).nullable(),
  buildYear: z
    .number()
    .int('Baujahr als ganze Jahreszahl')
    .min(1800, 'Baujahr ab 1800')
    .max(2100, 'Baujahr bis 2100')
    .nullable(),
  vehicleType: z.string().trim().max(40),
  cargo: z.string().trim().max(40),
  image: imageRefSchema,
  measuredLengthMm: lengthSchema,
  coupling: z.enum(couplingTypes),
  light: z.boolean(),
  sound: z.boolean(),
  smoke: z.boolean(),
  digitalCoupling: z.boolean(),
  available: z.boolean(),
  notes: z.string().max(500),
});

export const templateDataSchema = z.object({
  kind: z.enum(['locomotive', 'wagon']),
  name: z.string().trim().min(1, 'Bezeichnung fehlt').max(80),
  axles: z.number().int().min(1).max(12).nullable(),
  vehicleType: z.string().trim().max(40),
  cargo: z.string().trim().max(40),
  image: imageRefSchema,
  nominalLengthMm: lengthSchema,
});

/**
 * Neues Fahrzeug aus einer Vorlage: Bibliotheksfahrzeuge mit allen Daten der Fahrzeugdatenbank,
 * sonst Werte übernehmen und Länge ungemessen lassen.
 */
export function vehicleFromTemplate(template: TemplateView): VehicleData {
  if (template.vehicle) return structuredClone(template.vehicle);
  return {
    kind: template.kind,
    name: template.name,
    number: '',
    operator: '',
    manufacturer: '',
    articleNumber: '',
    axles: template.axles,
    buildYear: null,
    vehicleType: template.vehicleType,
    cargo: template.cargo,
    image: template.image,
    measuredLengthMm: null,
    coupling: 'nem362',
    light: template.kind === 'locomotive',
    sound: false,
    smoke: false,
    digitalCoupling: false,
    available: true,
    notes: '',
  };
}

export function emptyVehicle(kind: VehicleKind): VehicleData {
  return {
    kind,
    name: '',
    number: '',
    operator: '',
    manufacturer: '',
    articleNumber: '',
    axles: kind === 'wagon' ? 2 : null,
    buildYear: null,
    vehicleType: '',
    cargo: '',
    image: null,
    measuredLengthMm: null,
    coupling: 'nem362',
    light: kind === 'locomotive',
    sound: false,
    smoke: false,
    digitalCoupling: false,
    available: true,
    notes: '',
  };
}

/** Benennung eines Fahrzeugs: nur der Name (die Nummer steht in den Fahrzeugdaten). */
export function displayName(vehicle: Pick<VehicleData, 'name'>): string {
  return vehicle.name;
}

export type VehicleSort = 'default' | 'length-asc' | 'length-desc' | 'axles-asc' | 'axles-desc';

/** Sortiert nach Länge oder Achsen; Fahrzeuge ohne Wert stehen immer am Ende, Gleichstand nach Name. */
export function sortVehicles<T extends Pick<VehicleData, 'name' | 'axles' | 'measuredLengthMm'>>(
  vehicles: readonly T[],
  sort: VehicleSort,
): T[] {
  if (sort === 'default') return [...vehicles];
  const field = sort.startsWith('length') ? 'measuredLengthMm' : 'axles';
  const factor = sort.endsWith('desc') ? -1 : 1;
  return [...vehicles].sort((a, b) => {
    const x = a[field];
    const y = b[field];
    if (x === null && y === null) return a.name.localeCompare(b.name, 'de');
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * factor || a.name.localeCompare(b.name, 'de');
  });
}

/** Reine Fahrzeugdaten ohne Verwaltungsfelder (für Änderungen). */
export function vehicleDataOf(vehicle: Vehicle): VehicleData {
  return {
    kind: vehicle.kind,
    name: vehicle.name,
    number: vehicle.number,
    operator: vehicle.operator,
    // Ältere gespeicherte Fahrzeuge besitzen diese Felder noch nicht.
    manufacturer: vehicle.manufacturer ?? '',
    articleNumber: vehicle.articleNumber ?? '',
    axles: vehicle.axles,
    buildYear: vehicle.buildYear ?? null,
    vehicleType: vehicle.vehicleType,
    cargo: vehicle.cargo,
    image: vehicle.image,
    measuredLengthMm: vehicle.measuredLengthMm,
    coupling: vehicle.coupling,
    light: vehicle.light,
    sound: vehicle.sound,
    smoke: vehicle.smoke,
    digitalCoupling: hasDigitalCoupling(vehicle),
    available: vehicle.available,
    notes: vehicle.notes,
  };
}
