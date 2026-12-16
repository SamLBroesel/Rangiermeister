// Aufstellpositionen (Änderung „Aufstellen“, docs/Aufstellung.md). Reine Funktionen ohne UI und
// Speicher.
//
// - Je Standort gibt es feste Positionen: Nutzlänge ÷ Positionslänge (abgerundet). Die
//   Positionslänge ist (längstes + zweitlängstes verfügbares Fahrzeug) ÷ 2.
// - Position 1 liegt an der Zufahrt. An Prellbockgleisen liegt das Raster am Prellbock an
//   (wie die bisherige Aufstellung), sonst an der Zufahrt.
// - Gespeichert wird weiter als Placement (Abstand in mm ab der Zufahrt), damit Solver, Generator
//   und Spielzustand unverändert bleiben. Das Raster ist nur die Sicht darauf.
// - Zufälliges Ergänzen nimmt nie etwas weg, beachtet „Loks erlaubt“/„Wagen erlaubt“ und die
//   gewählten Standorte; von Hand darf jedes Fahrzeug auf jede Position.
import { frequencyWeights, weightedOrder, type Frequency } from '../frequency';
import { sample, shuffle, type Rng } from '../random';
import type { Difficulty } from '../shunting/order';
import type {
  Placement,
  SessionLocomotive,
  SessionTrait,
  SessionVehicle,
} from '../session/session';
import type { TrackSystem } from '../track/catalog';
import type { LayoutContent } from '../track/layout';
import { locationGeometry, type FarEnd } from '../track/locationGeometry';
import { locationAllows } from '../track/locations';

/** Höchstens dieser Anteil der Wagenpositionen wird beim Schwierigkeitsgrad angeboten. */
export const maxWagonShare = 0.8;
export const defaultLocomotiveTarget = 3;
export const maxLocomotiveTarget = 5;

/** Ein Standort mit seinen Positionen; slots[i] = Fahrzeug-ID oder null (Position i + 1). */
export interface LocationSlots {
  locationId: string;
  name: string;
  imageKey: string | null;
  usableMm: number;
  farEnd: FarEnd;
  allowsLocomotives: boolean;
  allowsWagons: boolean;
  /** Positionen aus der Nutzlänge (ohne Zusatzpositionen für ältere, dichter gepackte Zustände). */
  regularCount: number;
  slots: (string | null)[];
}

export type SetupGrid = LocationSlots[];

export interface SetupOptions {
  bonusTraits: boolean;
  malusTraits: boolean;
  /** Wahrscheinlichkeit in Prozent, dass eine Lok eine Eigenschaft erhält. */
  traitChance: number;
  /** Zahl der Auftragsangebote im Betriebstag (fest). */
  offerCount: number;
  /** Angebotene Schwierigkeiten im Betriebstag (mindestens eine). */
  offerDifficulties: Difficulty[];
  /** Schwierigkeitsgrad = Zahl der Wagen; null = Vorschlag (Mitte des Bereichs). */
  wagonTarget: number | null;
  locomotiveTarget: number;
  disabledLocationIds: string[];
  disabledVehicleIds: string[];
}

export const defaultSetupOptions: SetupOptions = {
  bonusTraits: true,
  malusTraits: true,
  traitChance: 25,
  offerCount: 3,
  offerDifficulties: ['easy', 'medium', 'hard'],
  wagonTarget: null,
  locomotiveTarget: defaultLocomotiveTarget,
  disabledLocationIds: [],
  disabledVehicleIds: [],
};

/**
 * Standardlänge einer Position: (längstes + zweitlängstes Fahrzeug) ÷ 2. Mit nur einem Fahrzeug
 * gilt dessen Länge, ohne Fahrzeuge 0.
 */
export function maxVehicleLength(vehicles: readonly SessionVehicle[]): number {
  const [longest = 0, second = longest] = vehicles
    .map((vehicle) => vehicle.lengthMm)
    .sort((a, b) => b - a);
  return (longest + second) / 2;
}

/**
 * Standortkarten je Standort = reguläre Stellplätze (Nutzlänge ÷ Positionslänge, abgerundet),
 * wie am realen Spieltisch: Ein Gleis mit 5 Stellplätzen liegt mit 5 Karten im Stapel.
 */
export function locationCardCounts(
  content: LayoutContent,
  system: TrackSystem,
  vehicles: readonly SessionVehicle[],
): Map<string, number> {
  const { grid } = gridFromPlacements(content, system, [], maxVehicleLength(vehicles));
  return new Map(grid.map((location) => [location.locationId, location.regularCount]));
}

/** Erster Abstand (mm ab Zufahrt) des Rasters eines Standorts. */
function gridBase(location: LocationSlots, slotMm: number): number {
  return location.farEnd === 'buffer'
    ? Math.max(0, location.usableMm - location.slots.length * slotMm)
    : 0;
}

/** Rasterweite: Positionslänge, bei Zusatzpositionen entsprechend kleiner. */
export function slotLength(location: LocationSlots, maxLengthMm: number): number {
  if (location.slots.length === 0) return maxLengthMm;
  return Math.min(maxLengthMm, location.usableMm / location.slots.length);
}

/**
 * Raster aus einem gespeicherten Zustand. Fahrzeuge werden nach ihrem Abstand der nächsten
 * Position zugeordnet; Reihenfolge bleibt erhalten. Stehen mehr Fahrzeuge auf einem Standort als
 * reguläre Positionen (ältere, dicht gepackte Zustände), gibt es entsprechend Zusatzpositionen.
 * Platzierungen auf unbekannten Standorten werden zurückgegeben (nicht stillschweigend verworfen).
 */
export function gridFromPlacements(
  content: LayoutContent,
  system: TrackSystem,
  placements: readonly Placement[],
  maxLengthMm: number,
): { grid: SetupGrid; dropped: Placement[] } {
  const grid: SetupGrid = [];
  const used = new Set<Placement>();
  for (const location of content.locations) {
    const geometry = locationGeometry(content, system, location);
    if (geometry.status !== 'ok') continue;
    const allows = locationAllows(content, location);
    const regularCount = maxLengthMm > 0 ? Math.floor(geometry.usableMm / maxLengthMm) : 0;
    const here = placements
      .filter((placement) => placement.locationId === location.id)
      .sort((a, b) => a.offsetMm - b.offsetMm);
    // Rangierpositionen nehmen mindestens ein Fahrzeug auf (der kürzeste Wagen passt hinein).
    const count = Math.max(regularCount, here.length, location.shuntingPosition ? 1 : 0);
    const entry: LocationSlots = {
      locationId: location.id,
      name: location.name,
      imageKey: location.imageKey,
      usableMm: geometry.usableMm,
      farEnd: geometry.farEnd,
      allowsLocomotives: allows.locomotives,
      allowsWagons: allows.wagons,
      regularCount,
      slots: Array.from({ length: count }, () => null),
    };
    const slotMm = slotLength(entry, maxLengthMm);
    const base = gridBase(entry, slotMm);
    const indices = here.map((placement) =>
      Math.min(count - 1, Math.max(0, Math.round((placement.offsetMm - base) / slotMm))),
    );
    for (let i = 1; i < indices.length; i++) {
      indices[i] = Math.max(indices[i] ?? 0, (indices[i - 1] ?? 0) + 1);
    }
    for (let i = indices.length - 1; i >= 0; i--) {
      indices[i] = Math.min(indices[i] ?? 0, count - (indices.length - i));
    }
    here.forEach((placement, i) => {
      entry.slots[indices[i] ?? i] = placement.vehicleId;
      used.add(placement);
    });
    grid.push(entry);
  }
  return { grid, dropped: placements.filter((placement) => !used.has(placement)) };
}

/**
 * Raster → Placements. Passt das Raster in die Nutzlänge, steht jedes Fahrzeug am Anfang seiner
 * Position (Lücken bleiben, wie auf dem Bildschirm); sonst lückenlos in Rasterreihenfolge.
 */
export function placementsFromGrid(
  grid: SetupGrid,
  vehicles: readonly SessionVehicle[],
  maxLengthMm: number,
): Placement[] {
  const lengthOf = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.lengthMm]));
  const placements: Placement[] = [];
  for (const location of grid) {
    const occupied = location.slots.flatMap((id, index) => (id ? [{ id, index }] : []));
    if (occupied.length === 0) continue;
    if (location.slots.length * maxLengthMm <= location.usableMm) {
      // Rasterpositionen; ein Fahrzeug länger als die Position (Positionslänge = Mittel der zwei
      // längsten) schiebt die folgenden weiter, damit nichts überlappt.
      const base = gridBase(location, maxLengthMm);
      const onGrid: Placement[] = [];
      let end = 0;
      for (const { id, index } of occupied) {
        const offsetMm = Math.max(Math.floor(base + index * maxLengthMm), end);
        onGrid.push({ vehicleId: id, locationId: location.locationId, slotId: '', offsetMm });
        end = offsetMm + (lengthOf.get(id) ?? 0);
      }
      if (end <= location.usableMm) {
        placements.push(...onGrid);
        continue;
      }
    }
    // Zusatzpositionen: lückenlos packen (am Prellbock anliegend bzw. ab der Zufahrt).
    const total = occupied.reduce((sum, { id }) => sum + (lengthOf.get(id) ?? 0), 0);
    let offset = location.farEnd === 'buffer' ? Math.max(0, location.usableMm - total) : 0;
    for (const { id } of occupied) {
      placements.push({
        vehicleId: id,
        locationId: location.locationId,
        slotId: '',
        offsetMm: offset,
      });
      offset += lengthOf.get(id) ?? 0;
    }
  }
  return placements;
}

export function placedIds(grid: SetupGrid): Set<string> {
  return new Set(grid.flatMap((location) => location.slots.filter((id): id is string => !!id)));
}

export function setSlot(
  grid: SetupGrid,
  locationId: string,
  index: number,
  vehicleId: string | null,
): SetupGrid {
  if (vehicleId && placedIds(grid).has(vehicleId)) return grid; // jedes Fahrzeug nur einmal
  return grid.map((location) =>
    location.locationId === locationId
      ? { ...location, slots: location.slots.map((id, i) => (i === index ? vehicleId : id)) }
      : location,
  );
}

/**
 * Fahrzeug von einer Position auf eine andere setzen (Ziehen und Ablegen). Ist das Ziel belegt,
 * tauschen beide Fahrzeuge die Plätze; eine leere Ausgangsposition ändert nichts.
 */
export function moveSlot(
  grid: SetupGrid,
  from: { locationId: string; index: number },
  to: { locationId: string; index: number },
): SetupGrid {
  if (from.locationId === to.locationId && from.index === to.index) return grid;
  const moving = grid.find((location) => location.locationId === from.locationId)?.slots[
    from.index
  ];
  const target = grid.find((location) => location.locationId === to.locationId)?.slots[to.index];
  if (!moving || target === undefined) return grid;
  return grid.map((location) => ({
    ...location,
    slots: location.slots.map((id, index) => {
      if (location.locationId === from.locationId && index === from.index) return target;
      if (location.locationId === to.locationId && index === to.index) return moving;
      return id;
    }),
  }));
}

export function clearGrid(grid: SetupGrid): SetupGrid {
  return grid.map((location) => ({
    ...location,
    // Zusatzpositionen verschwinden mit ihren Fahrzeugen.
    slots: Array.from({ length: location.regularCount }, () => null),
  }));
}

export interface TargetRange {
  wagonMin: number;
  wagonMax: number;
  locomotiveMax: number;
}

/** Bereich der Schieberegler aus den gewählten Standorten und Fahrzeugen. */
export function targetRange(
  grid: SetupGrid,
  options: Pick<SetupOptions, 'disabledLocationIds'>,
  wagonsAvailable: number,
  locomotivesAvailable: number,
): TargetRange {
  const enabled = grid.filter(
    (location) => !options.disabledLocationIds.includes(location.locationId),
  );
  const wagonSlots = enabled
    .filter((location) => location.allowsWagons)
    .reduce((sum, location) => sum + location.regularCount, 0);
  const locoSlots = enabled
    .filter((location) => location.allowsLocomotives)
    .reduce((sum, location) => sum + location.regularCount, 0);
  const wagonMax = Math.max(0, Math.min(Math.floor(wagonSlots * maxWagonShare), wagonsAvailable));
  return {
    wagonMin: Math.min(1, wagonMax),
    wagonMax,
    locomotiveMax: Math.max(0, Math.min(maxLocomotiveTarget, locomotivesAvailable, locoSlots)),
  };
}

export function effectiveWagonTarget(options: SetupOptions, range: TargetRange): number {
  const wanted = options.wagonTarget ?? Math.ceil((range.wagonMin + range.wagonMax) / 2);
  return Math.max(range.wagonMin, Math.min(range.wagonMax, wanted));
}

export function effectiveLocomotiveTarget(options: SetupOptions, range: TargetRange): number {
  return Math.max(
    Math.min(1, range.locomotiveMax),
    Math.min(range.locomotiveMax, options.locomotiveTarget),
  );
}

export interface FillResult {
  grid: SetupGrid;
  addedLocomotives: number;
  addedWagons: number;
  /** Fehlende Fahrzeuge, für die es keinen passenden freien Platz oder kein Fahrzeug mehr gab. */
  missingLocomotives: number;
  missingWagons: number;
}

/**
 * Ergänzt zufällig bis zu den Zielwerten. Bereits aufgestellte Fahrzeuge zählen mit und bleiben
 * stehen. Nur ausgewählte Standorte und Fahrzeuge; Loks nur auf Standorte mit „Loks erlaubt“,
 * Wagen nur auf Standorte mit „Wagen erlaubt“.
 */
/**
 * Loks, die in diesem Standort eingesperrt wären (Regel vom 15.12.2026): Wagen stehen zwischen ihr
 * und der Zufahrt, und zum anderen Ende kommt sie auch nicht weg (Prellbock bzw. offenes Ende oder
 * Wagen dazwischen). Loks dazwischen zählen nicht, sie fahren selbst weg.
 */
export function trappedLocosIn(
  location: LocationSlots,
  kindOf: (vehicleId: string) => SessionVehicle['kind'] | undefined,
): string[] {
  const isWagon = (id: string | null) => !!id && kindOf(id) === 'wagon';
  return location.slots.flatMap((id, index) => {
    if (!id || kindOf(id) !== 'locomotive') return [];
    const towardAccess = location.slots.slice(0, index).some(isWagon);
    const towardFar =
      location.farEnd !== 'continues' || location.slots.slice(index + 1).some(isWagon);
    return towardAccess && towardFar ? [id] : [];
  });
}

/** Hinweise auf eingesperrte Loks in einem Raster (für die Aufstellung von Hand). */
export function trappedLocoHints(grid: SetupGrid, vehicles: readonly SessionVehicle[]): string[] {
  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  return grid.flatMap((location) =>
    trappedLocosIn(location, (id) => byId.get(id)?.kind).map(
      (id) =>
        `${byId.get(id)?.name ?? id} ist auf „${location.name}“ eingesperrt: Zwischen ihr und der Zufahrt stehen Wagen.`,
    ),
  );
}

export function fillGrid(
  rng: Rng,
  grid: SetupGrid,
  vehicles: readonly SessionVehicle[],
  options: SetupOptions,
  targets: { locomotives: number; wagons: number },
): FillResult {
  const next = grid.map((location) => ({ ...location, slots: [...location.slots] }));
  const placed = placedIds(next);
  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const placedOfKind = (kind: SessionVehicle['kind']) =>
    [...placed].filter((id) => byId.get(id)?.kind === kind).length;
  const pool = (kind: SessionVehicle['kind']) =>
    shuffle(
      rng,
      vehicles.filter(
        (vehicle) =>
          vehicle.kind === kind &&
          !placed.has(vehicle.id) &&
          !options.disabledVehicleIds.includes(vehicle.id),
      ),
    );
  const result = { addedLocomotives: 0, addedWagons: 0, missingLocomotives: 0, missingWagons: 0 };
  for (const kind of ['locomotive', 'wagon'] as const) {
    const target = kind === 'locomotive' ? targets.locomotives : targets.wagons;
    const need = Math.max(0, target - placedOfKind(kind));
    const candidates = pool(kind);
    let added = 0;
    for (let n = 0; n < need; n++) {
      const free = next.flatMap((location) =>
        options.disabledLocationIds.includes(location.locationId) ||
        !(kind === 'locomotive' ? location.allowsLocomotives : location.allowsWagons)
          ? []
          : location.slots.flatMap((id, index) =>
              id === null && index < location.regularCount ? [{ location, index }] : [],
            ),
      );
      const vehicle = candidates[n];
      // Keine Lok einsperren: Plätze auslassen, auf denen das Fahrzeug eine Lok einsperren würde.
      const kindOf = (id: string) => (id === vehicle?.id ? vehicle.kind : byId.get(id)?.kind);
      const harmless = free.filter(({ location, index }) => {
        const before = trappedLocosIn(location, kindOf).length;
        const trial = {
          ...location,
          slots: location.slots.map((id, i) => (i === index ? (vehicle?.id ?? null) : id)),
        };
        return trappedLocosIn(trial, kindOf).length <= before;
      });
      if (!vehicle || harmless.length === 0) break;
      const [sampled] = sample(rng, harmless, 1);
      // Loks im gewählten Standort möglichst nah an die Zufahrt: dahinter bleibt Platz für Wagen,
      // ohne die Lok einzusperren.
      const spot =
        kind === 'locomotive' && sampled
          ? harmless.find((entry) => entry.location === sampled.location)
          : sampled;
      if (!spot) break;
      spot.location.slots[spot.index] = vehicle.id;
      placed.add(vehicle.id);
      added++;
    }
    if (kind === 'locomotive') {
      result.addedLocomotives = added;
      result.missingLocomotives = need - added;
    } else {
      result.addedWagons = added;
      result.missingWagons = need - added;
    }
  }
  return { grid: next, ...result };
}

/** Häufigkeit je Eigenschaft (Einstellungen); fehlt eine, gilt „normal“. */
export type TraitFrequencies = Readonly<Record<string, Frequency>>;

function traitWeight(frequencies: TraitFrequencies | undefined, id: string): number {
  return frequencyWeights[frequencies?.[id] ?? 'normal'];
}

/**
 * Eigenschaften, aus denen beim Start gelost wird (Bonus = positiv, Malus = negativ); unter
 * Einstellungen ausgeschaltete fallen heraus.
 */
export function traitPool(
  traits: readonly SessionTrait[],
  options: Pick<SetupOptions, 'bonusTraits' | 'malusTraits'>,
  frequencies?: TraitFrequencies,
): SessionTrait[] {
  return traits.filter(
    (trait) =>
      traitWeight(frequencies, trait.id) > 0 &&
      (trait.type === 'Positiv'
        ? options.bonusTraits
        : trait.type === 'Negativ'
          ? options.malusTraits
          : options.bonusTraits || options.malusTraits),
  );
}

/** Eigenschaften in gewichteter Zufallsreihenfolge (selten 1, normal 2, häufig 4). */
export function weightedTraits(
  rng: Rng,
  traits: readonly SessionTrait[],
  frequencies?: TraitFrequencies,
): SessionTrait[] {
  return weightedOrder(rng, traits, (trait) => traitWeight(frequencies, trait.id));
}

/** Leere Eigenschafts-ID: Lok ohne Eigenschaft (beide Gruppen ausgeschaltet). */
export const noTraitId = '';

/**
 * Beim Start: Jede aufgestellte Lok erhält mit der eingestellten Wahrscheinlichkeit eine eigene
 * Eigenschaft aus den eingeschalteten Gruppen, gewichtet nach den Häufigkeiten unter Einstellungen
 * (ohne Zurücklegen, keine doppelten, „aus“ nie). Reicht der
 * Vorrat nicht, fahren die übrigen ohne Eigenschaft. Sind beide Gruppen aus, fahren alle ohne.
 */
export function drawTraits(
  rng: Rng,
  locomotiveIds: readonly string[],
  traits: readonly SessionTrait[],
  options: Pick<SetupOptions, 'bonusTraits' | 'malusTraits'> & { traitChance?: number },
  frequencies?: TraitFrequencies,
): SessionLocomotive[] {
  const chance = Math.min(100, Math.max(0, options.traitChance ?? 100)) / 100;
  const pool = weightedTraits(rng, traitPool(traits, options, frequencies), frequencies);
  return locomotiveIds.map((vehicleId) => {
    const gets = rng() < chance;
    const trait = gets ? pool.shift() : undefined;
    return { vehicleId, traitId: trait?.id ?? noTraitId };
  });
}
