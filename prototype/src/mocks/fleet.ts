// Beispielfuhrpark für den Design-Dummy. Bilder und Achszahlen stammen aus data/vehicle-library.json;
// Namen, Nummern und Ausstattung sind Beispielwerte. Längen sind bewusst nicht vermessen (null),
// außer wenigen als „Beispielwert“ gekennzeichneten Einträgen zur Darstellung des Eingabefelds.
import { vehicleLibrary } from '../data/repository';
import type { Locomotive, Wagon } from '../model/types';

function libraryImage(templateId: string): string {
  const entry = vehicleLibrary.find((vehicle) => vehicle.id === templateId);
  if (!entry) throw new Error(`Fahrzeugvorlage ${templateId} fehlt in vehicle-library.json`);
  return entry.image.replace(/^branding\//, '').replace(/\.png$/, '.webp');
}

function libraryAxles(templateId: string): 2 | 4 {
  const axles = vehicleLibrary.find((vehicle) => vehicle.id === templateId)?.axles;
  return axles === 2 ? 2 : 4;
}

/** IDs mit Beispiellänge, damit die Ansicht ein ausgefülltes Feld zeigt. */
export const exampleLengthIds = new Set(['lok-1', 'wag-01']);

export const demoLocomotives: Locomotive[] = [
  {
    id: 'lok-1',
    templateId: 'br365-db',
    name: 'BR 365',
    operator: 'DB',
    kind: 'Diesel-Rangierlok',
    image: libraryImage('br365-db'),
    measuredLengthMm: 120,
    sound: true,
    smoke: false,
    light: true,
    available: true,
  },
  {
    id: 'lok-2',
    templateId: 'br80',
    name: 'BR 80',
    operator: 'DRG',
    kind: 'Dampf-Tenderlok',
    image: libraryImage('br80'),
    measuredLengthMm: null,
    sound: true,
    smoke: true,
    light: true,
    available: true,
  },
  {
    id: 'lok-3',
    templateId: 'g6',
    name: 'G 6',
    operator: 'Privatbahn',
    kind: 'Diesel-Rangierlok',
    image: libraryImage('g6'),
    measuredLengthMm: null,
    sound: false,
    smoke: false,
    light: true,
    available: true,
  },
  {
    id: 'lok-4',
    templateId: 'dr106-2',
    name: 'BR 106',
    operator: 'DR',
    kind: 'Diesel-Rangierlok',
    image: libraryImage('dr106-2'),
    measuredLengthMm: null,
    sound: false,
    smoke: false,
    light: true,
    available: true,
  },
  {
    id: 'lok-5',
    templateId: 'br365-railadventure',
    name: 'BR 365',
    operator: 'Privatbahn',
    kind: 'Diesel-Rangierlok',
    image: libraryImage('br365-railadventure'),
    measuredLengthMm: null,
    sound: true,
    smoke: false,
    light: true,
    available: false,
  },
];

interface WagonSeed {
  templateId: string;
  name: string;
  type: string;
  cargo: string;
  count: number;
}

const wagonSeeds: WagonSeed[] = [
  {
    templateId: 'gedeckt',
    name: 'Gedeckter Güterwagen',
    type: 'Gedeckt',
    cargo: 'Stückgut',
    count: 2,
  },
  {
    templateId: 'offener-wagen',
    name: 'Offener Güterwagen',
    type: 'Offen',
    cargo: 'Schrott',
    count: 2,
  },
  { templateId: 'kohle-zweiachsig', name: 'Kohlewagen', type: 'Offen', cargo: 'Kohle', count: 3 },
  {
    templateId: 'bauwagen-zweiachsig',
    name: 'Bauzugwagen',
    type: 'Bauzug',
    cargo: 'Leer',
    count: 2,
  },
  { templateId: 'vtg-kessel', name: 'Kesselwagen', type: 'Kessel', cargo: 'Mineralöl', count: 2 },
  { templateId: 'bp-kessel', name: 'Kesselwagen', type: 'Kessel', cargo: 'Heizöl', count: 1 },
  { templateId: 'gatx', name: 'Kesselwagen', type: 'Kessel', cargo: 'Chemie', count: 1 },
  {
    templateId: 'db-planenwagen',
    name: 'Schiebeplanenwagen',
    type: 'Planen',
    cargo: 'Coils',
    count: 1,
  },
  {
    templateId: 'schiebewand',
    name: 'Schiebewandwagen',
    type: 'Gedeckt',
    cargo: 'Paletten',
    count: 1,
  },
  { templateId: 'fals', name: 'Selbstentladewagen', type: 'Schüttgut', cargo: 'Erz', count: 1 },
  {
    templateId: 'falns',
    name: 'Selbstentladewagen',
    type: 'Schüttgut',
    cargo: 'Schotter',
    count: 1,
  },
  {
    templateId: 'schuettgut',
    name: 'Schüttgutwagen',
    type: 'Schüttgut',
    cargo: 'Getreide',
    count: 1,
  },
  { templateId: 'flachwagen', name: 'Rungenwagen', type: 'Flach', cargo: 'Stahlträger', count: 1 },
  { templateId: 'holz', name: 'Holztransportwagen', type: 'Flach', cargo: 'Rundholz', count: 1 },
  { templateId: 'schwerlast', name: 'Schwerlastwagen', type: 'Flach', cargo: 'Trafo', count: 1 },
  {
    templateId: 'autotransport',
    name: 'Autotransportwagen',
    type: 'Autotransport',
    cargo: 'Pkw',
    count: 1,
  },
];

export const demoWagons: Wagon[] = wagonSeeds
  .flatMap((seed) =>
    Array.from({ length: seed.count }, (): Wagon => ({
      id: '',
      templateId: seed.templateId,
      name: seed.name,
      number: '',
      type: seed.type,
      cargo: seed.cargo,
      axles: libraryAxles(seed.templateId),
      image: libraryImage(seed.templateId),
      measuredLengthMm: null,
      available: !(seed.templateId === 'schwerlast'),
    })),
  )
  .map((wagon, index, all) => {
    const id = `wag-${String(index + 1).padStart(2, '0')}`;
    // Laufende Nummer je Bezeichnung, damit gleichnamige Wagen eindeutig bleiben.
    const number = all.slice(0, index + 1).filter((other) => other.name === wagon.name).length;
    return {
      ...wagon,
      id,
      number: `Nr. ${number}`,
      measuredLengthMm: exampleLengthIds.has(id) ? 142 : null,
    };
  });

export function findWagon(id: string): Wagon | undefined {
  return demoWagons.find((wagon) => wagon.id === id);
}

export function findLocomotive(id: string): Locomotive | undefined {
  return demoLocomotives.find((locomotive) => locomotive.id === id);
}
