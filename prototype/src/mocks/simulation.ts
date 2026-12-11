// SIMULIERTE Abläufe für den Design-Dummy – keine Fachlogik.
// Aufstellung und Auftragsangebote werden hier nur so weit erzeugt, dass sich die Oberfläche
// realistisch beurteilen lässt. Es gibt keine Längen-, Topologie- oder Machbarkeitsprüfung und
// keinen Solver. Die echte Aufstellung (Phase 2) und der Generator mit validierter Musterlösung
// (Phase 3) werden unabhängig von dieser Datei neu entwickelt.
import { demoLayout, orderTemplates, traits } from '../data/repository';
import type {
  DemoOrder,
  Difficulty,
  Locomotive,
  Location,
  Occupancy,
  SessionLocomotive,
  Wagon,
} from '../model/types';

export type Random = () => number;

/** Kleiner deterministischer Zufallsgenerator (mulberry32), damit Demo-Abläufe reproduzierbar sind. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(items: readonly T[], random: Random): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('Leere Auswahl');
  return item;
}

export function shuffle<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other] as T, result[index] as T];
  }
  return result;
}

/** W10: 1–10 (die aufgedruckte 0 zählt als 10). */
export function rollD10(random: Random): number {
  return Math.floor(random() * 10) + 1;
}

export interface DemoSetup {
  dieRoll: number;
  wagonCount: number;
  locomotives: SessionLocomotive[];
  occupancy: Occupancy;
  locomotivePositions: Record<string, string>;
  notice: string | null;
}

/** Demo-Aufstellung: 3 Loks mit je einer Eigenschaft, 7 + W10 Wagen auf die Standorte verteilt. */
export function generateDemoSetup(input: {
  locomotives: readonly Locomotive[];
  wagons: readonly Wagon[];
  locations: readonly Location[];
  locomotiveCount: number;
  random: Random;
}): DemoSetup {
  const { random } = input;
  const dieRoll = rollD10(random);
  const requested = 7 + dieRoll;
  const capacity = input.locations.reduce((sum, location) => sum + location.capacityHint, 0);
  const availableWagons = input.wagons.filter((wagon) => wagon.available);
  const wagonCount = Math.min(requested, availableWagons.length, capacity);
  const notice =
    wagonCount < requested
      ? `Gewürfelt: ${requested} Wagen. Verfügbar bzw. aufstellbar sind nur ${wagonCount} – kleinere Anzahl wird angeboten.`
      : null;

  const chosenLocomotives = shuffle(
    input.locomotives.filter((locomotive) => locomotive.available),
    random,
  ).slice(0, input.locomotiveCount);
  const traitPool = shuffle(traits, random);
  const locomotives = chosenLocomotives.map((locomotive, index) => ({
    locomotiveId: locomotive.id,
    traitId: (traitPool[index] ?? traitPool[0])?.id ?? '',
    completedOrders: 0,
  }));

  const chosenWagons = shuffle(availableWagons, random).slice(0, wagonCount);
  const occupancy: Occupancy = Object.fromEntries(input.locations.map((loc) => [loc.id, []]));
  const slots = shuffle(
    input.locations.flatMap((location) =>
      Array.from({ length: location.capacityHint }, () => location.id),
    ),
    random,
  );
  chosenWagons.forEach((wagon, index) => {
    const locationId = slots[index];
    if (locationId) occupancy[locationId]?.push(wagon.id);
  });

  const locomotivePositions = Object.fromEntries(
    locomotives.map((entry, index) => [entry.locomotiveId, `Lokstellplatz ${index + 1}`]),
  );

  return { dieRoll, wagonCount, locomotives, occupancy, locomotivePositions, notice };
}

function cloneOccupancy(occupancy: Occupancy): Occupancy {
  return Object.fromEntries(Object.entries(occupancy).map(([key, value]) => [key, [...value]]));
}

type Position = 'vordersten' | 'hintersten';

interface TransportVariant {
  template: string;
  takeFrom: Position;
  putTo: 'vorderste' | 'hinterste';
}

const transportVariants: TransportVariant[] = [
  { template: 'vordersten', takeFrom: 'vordersten', putTo: 'vorderste' },
  { template: 'vordersten', takeFrom: 'vordersten', putTo: 'hinterste' },
  { template: 'hintersten', takeFrom: 'hintersten', putTo: 'vorderste' },
  { template: 'hintersten', takeFrom: 'hintersten', putTo: 'hinterste' },
];

function fillTemplate(template: string, a: Location, b: Location): string {
  return template.replaceAll('[A]', a.name).replaceAll('[B]', b.name);
}

function demoSteps(locomotiveName: string, source: Location, target: Location): string[] {
  return [
    `${locomotiveName} vom Lokstellplatz über das Ausziehgleis an ${source.name} heranfahren.`,
    `Geforderten Wagen in ${source.name} ankuppeln; vorgelagerte Wagen zunächst mitnehmen.`,
    'Gruppe ins Ausziehgleis ziehen, Weichen umstellen.',
    'Nicht beteiligte Wagen vorübergehend auf einem freien Gleis abstellen.',
    `Zielwagen in ${target.name} an die geforderte Position drücken und abkuppeln.`,
    'Zwischengeparkte Wagen in ihre Ausgangsreihenfolge zurückstellen.',
  ];
}

/** Erzeugt bis zu `count` Demo-Angebote (Einzeltransport und Tausch) aus den CSV-Vorlagen. */
export function generateDemoOffers(input: {
  occupancy: Occupancy;
  locations: readonly Location[];
  locomotives: readonly { id: string; name: string }[];
  count: number;
  difficultyFilter: Difficulty | 'Alle';
  firstNumber: number;
  random: Random;
}): DemoOrder[] {
  const { occupancy, locations, random } = input;
  const offers: DemoOrder[] = [];
  const locomotiveIds = input.locomotives.map((locomotive) => locomotive.id);
  const filled = locations.filter((location) => (occupancy[location.id]?.length ?? 0) > 0);
  const withSpace = locations.filter(
    (location) => (occupancy[location.id]?.length ?? 0) < location.capacityHint,
  );

  for (let attempt = 0; attempt < 40 && offers.length < input.count; attempt += 1) {
    const source = pick(filled, random);
    const isSwap = random() < 0.35;
    const targets = (isSwap ? filled : withSpace).filter((location) => location.id !== source.id);
    if (targets.length === 0) continue;
    const target = pick(targets, random);
    const before = cloneOccupancy(occupancy);
    const after = cloneOccupancy(occupancy);
    const sourceWagons = after[source.id] ?? [];
    const targetWagons = after[target.id] ?? [];
    let text: string;
    let difficulty: Difficulty;
    let family: string;
    let wagonIds: string[];

    if (isSwap) {
      const sourceWagon = sourceWagons.pop();
      const targetWagon = targetWagons.shift();
      if (!sourceWagon || !targetWagon) continue;
      sourceWagons.push(targetWagon);
      targetWagons.unshift(sourceWagon);
      const prefix = 'Tausche den hintersten Wagen von [A] mit dem vordersten Wagen von [B]';
      const match = orderTemplates.find((t) => t.text.startsWith(prefix));
      text = fillTemplate(match?.text ?? `${prefix}.`, source, target);
      family = match?.category ?? 'Wagentausch';
      difficulty = match?.difficulty ?? 'Schwer';
      wagonIds = [sourceWagon, targetWagon];
    } else {
      const variant = pick(transportVariants, random);
      const wagon = variant.takeFrom === 'vordersten' ? sourceWagons.shift() : sourceWagons.pop();
      if (!wagon) continue;
      if (variant.putTo === 'vorderste') targetWagons.unshift(wagon);
      else targetWagons.push(wagon);
      const prefix = `Bringe den ${variant.template} Wagen von [A] an die ${variant.putTo} Position in [B]`;
      const match = orderTemplates.find((t) => t.text.startsWith(prefix));
      text = fillTemplate(match?.text ?? `${prefix}.`, source, target);
      family = match?.category ?? 'Einzeltransport';
      difficulty = match?.difficulty ?? 'Leicht';
      wagonIds = [wagon];
    }

    if (input.difficultyFilter !== 'Alle' && difficulty !== input.difficultyFilter) continue;
    if (offers.some((offer) => offer.text === text)) continue;

    const eligible = locomotiveIds.filter(() => random() > 0.25);
    const eligibleLocomotiveIds = eligible.length > 0 ? eligible : locomotiveIds;
    const firstEligible = input.locomotives.find((l) => l.id === eligibleLocomotiveIds[0]);
    offers.push({
      id: `order-${input.firstNumber + offers.length}`,
      number: input.firstNumber + offers.length,
      family,
      text,
      difficulty,
      sourceLocationId: source.id,
      targetLocationId: target.id,
      wagonIds,
      eligibleLocomotiveIds,
      before,
      after,
      solutionSteps: demoSteps(firstEligible?.name ?? 'Lok', source, target),
    });
  }
  return offers;
}

export function demoLocations(): Location[] {
  return demoLayout.locations;
}
