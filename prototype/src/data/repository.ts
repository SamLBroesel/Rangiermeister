// Anbindung der mitgelieferten Projektdaten aus ../data und ../docs. Es werden keine Kopien angelegt;
// Vite bündelt die Dateien zur Build-Zeit. Die Originaldaten bleiben unverändert.
import catalogJson from '../../../data/track-systems/maerklin-c/catalog.json';
import timesaverJson from '../../../data/example-layouts/timesaver/layout-glp-import.json';
import demoLayoutJson from '../../../data/example-layout.json';
import traitsJson from '../../../data/traits.json';
import vehicleLibraryJson from '../../../data/vehicle-library.json';
import orderCardsCsv from '../../../data/Rangiermeister_Auftragskarten.csv?raw';
import furtherOrderCardsCsv from '../../../data/Rangiermeister_Weitere_Auftragskarten.csv?raw';
import traitsMarkdown from '../../../docs/Lokeigenschaften.md?raw';
import eventsMarkdown from '../../../docs/Betriebsbedingungen.md?raw';
import rulesMarkdown from '../../../docs/Spielregeln.md?raw';
import type { CatalogItem, ImportedLayout } from '../trackplan/geometry';
import type { Difficulty, Location, OrderTemplate, Trait, TraitType } from '../model/types';
import { parseSemicolonCsv } from './csv';
import { parseFirstTable, parseModes, parseTraitDrafts } from './markdown';

const trackIconUrls = import.meta.glob<string>(
  '../../../data/track-systems/maerklin-c/icons/*.svg',
  { eager: true, query: '?url', import: 'default' },
);

export const trackCatalog = {
  manufacturer: catalogJson.manufacturer,
  trackSystem: catalogJson.trackSystem,
  gaugeMm: catalogJson.gaugeMm,
  items: catalogJson.items as unknown as CatalogItem[],
};

export function trackIconUrl(item: CatalogItem): string | undefined {
  const fileName = item.icon.split('/').pop();
  const key = Object.keys(trackIconUrls).find((path) => path.endsWith(`/${fileName}`));
  return key ? trackIconUrls[key] : undefined;
}

export const timesaverLayout = timesaverJson as unknown as ImportedLayout & {
  schemaVersion: string;
  trackSystem: string;
  sourceScaleMmPerUnit: number;
  gameDefaults: { wagonSlots: number; locomotives: number; wagonBase: number; wagonDie: number };
};

export interface VehicleLibraryEntry {
  id: string;
  kind: 'wagon' | 'locomotive';
  image: string;
  measuredLengthMm: number | null;
  axles: number | null;
  requiresVerification: boolean;
}

export const vehicleLibrary = vehicleLibraryJson as VehicleLibraryEntry[];

const traitDrafts = parseTraitDrafts(traitsMarkdown);

export const traits: Trait[] = traitsJson.map((trait) => ({
  id: trait.id,
  name: trait.name,
  type: trait.type as TraitType,
  originalText: trait.originalText,
  digitalDraft: traitDrafts.get(trait.name) ?? null,
  implementationStatus: trait.implementationStatus,
}));

function toTemplates(csv: string, source: string): OrderTemplate[] {
  return parseSemicolonCsv(csv).map((row) => ({
    category: row.Kategorie ?? '',
    text: row.Auftragstext ?? '',
    preconditionA: row.Voraussetzung_A ?? '',
    preconditionB: row.Voraussetzung_B ?? '',
    result: row.Ergebnis ?? '',
    difficulty: (row.Schwierigkeit ?? 'Mittel') as Difficulty,
    source,
  }));
}

export const orderTemplates: OrderTemplate[] = [
  ...toTemplates(orderCardsCsv, 'Rangiermeister_Auftragskarten.csv'),
  ...toTemplates(furtherOrderCardsCsv, 'Rangiermeister_Weitere_Auftragskarten.csv'),
];

/** Grafiken je Standortname der fiktiven Demoanlage (branding/locations). */
const locationImages: Record<string, string> = {
  Güterschuppen: 'locations/gueterschuppen.webp',
  'Unteres Tanklager': 'locations/unteres-tanklager.webp',
  'Oberes Tanklager': 'locations/oberes-tanklager.webp',
  Schüttgutterminal: 'locations/schuettgutterminal.webp',
  'Stückgutterminal 1': 'locations/stueckgutterminal-gleis1.webp',
  'Stückgutterminal 2': 'locations/stueckgutterminal-gleis2.webp',
  Übergabegleis: 'locations/uebergabegleis.webp',
};

export const demoLayout = {
  name: demoLayoutJson.name,
  isExample: demoLayoutJson.isExample,
  topologyStatus: demoLayoutJson.topologyStatus,
  locations: demoLayoutJson.locations.map((location, index): Location => ({
    id: `loc-${index + 1}`,
    name: location.name,
    image: locationImages[location.name] ?? 'icons/standort.webp',
    capacityHint: location.capacityHint,
    lengthMm: location.lengthMm,
    role: location.name === 'Übergabegleis' ? 'interchange' : 'siding',
  })),
};

/** Stückliste der Beispielanlage: Anzahl je Artikelnummer. */
export function billOfMaterials(
  layout: ImportedLayout,
): { articleNumber: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const piece of layout.pieces) {
    counts.set(piece.articleNumber, (counts.get(piece.articleNumber) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([articleNumber, count]) => ({ articleNumber, count }))
    .sort((a, b) => b.count - a.count || a.articleNumber.localeCompare(b.articleNumber));
}

export interface EventDefinition {
  id: string;
  name: string;
  effect: string;
  /** Ereignisse, die Fahrzeuge oder Regeln ändern, invalidieren Lösungen (docs/Betriebsbedingungen.md). */
  changesState: boolean;
}

const stateChangingEvents = new Set(['Lokwechsel', 'Wagenwechsel', 'Ankunft', 'Abholung']);

export const eventDefinitions: EventDefinition[] = parseFirstTable(eventsMarkdown).map(
  ([name = '', effect = '']) => ({
    id: name.toLowerCase(),
    name,
    effect,
    changesState: stateChangingEvents.has(name),
  }),
);

export const modeDescriptions = parseModes(rulesMarkdown);
