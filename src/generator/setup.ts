// Zufälliger Spielaufbau (docs/Spielregeln.md, Vorbereitung). Reine Funktion ohne UI und Speicher:
// gleicher Seed und gleiche Eingaben ergeben dieselbe Aufstellung.
//
// - Loks: locomotiveCount unterschiedliche Loks, je eine zufällige Eigenschaft (ohne Zurücklegen).
// - Wagen: ohne Zurücklegen zufällig aus den gewählten Wagen gezogen.
// - Positionen: keine festen Stellplätze. Jedes Fahrzeug kommt auf einen zufälligen Standort, der
//   seine Art erlaubt (Loks erlaubt / Wagen erlaubt) und dessen restliche Nutzlänge reicht. Je
//   Standort stehen die Fahrzeuge in zufälliger Reihenfolge lückenlos ab der Zufahrt bzw. am
//   Prellbock anliegend.
// - Passt es nicht, wird neu gezogen (begrenzte Versuche).
// - Zu wenige Fahrzeuge oder zu wenig Gleislänge werden nie stillschweigend ausgeglichen: Ergebnis
//   „insufficient“ mit der größtmöglichen Zahl, die die UI ausdrücklich anbietet.
import { createRng, sample, shuffle, type Rng } from '../domain/random';
import type {
  Placement,
  SessionLocomotive,
  SessionTrait,
  SessionVehicle,
  Setup,
} from '../domain/session/session';
import type { TrackSystem } from '../domain/track/catalog';
import type { LayoutContent } from '../domain/track/layout';
import { locationGeometry, type FarEnd } from '../domain/track/locationGeometry';
import { locationAllows } from '../domain/track/locations';

export interface SetupInput {
  content: LayoutContent;
  system: TrackSystem;
  /** Zur Auswahl stehende Loks (vom Benutzer gewählt, einsatzbereit, vermessen). */
  locomotives: readonly SessionVehicle[];
  wagons: readonly SessionVehicle[];
  traits: readonly SessionTrait[];
  locomotiveCount: number;
  wagonCount: number;
  seed: number;
  maxAttempts?: number;
}

export interface SetupCapacity {
  /** Summe der Nutzlängen aller Standorte, die Wagen erlauben. */
  wagonTrackMm: number;
  /** Summe der Nutzlängen aller Standorte, die Loks erlauben. */
  locomotiveTrackMm: number;
  maxWagons: number;
  maxLocomotives: number;
  /** Standorte mit ungültiger Geometrie (sollten bei freigegebener Anlage nicht vorkommen). */
  invalidLocations: string[];
}

export type SetupResult =
  | { status: 'ok'; setup: Setup }
  | { status: 'insufficient'; capacity: SetupCapacity; problems: string[] }
  | { status: 'noFit'; message: string };

interface LocationInfo {
  usableMm: number;
  farEnd: FarEnd;
  wagons: boolean;
  locomotives: boolean;
}

function locationInfos(content: LayoutContent, system: TrackSystem) {
  const infos = new Map<string, LocationInfo>();
  const invalid: string[] = [];
  for (const location of content.locations) {
    const geometry = locationGeometry(content, system, location);
    if (geometry.status === 'ok')
      infos.set(location.id, {
        usableMm: geometry.usableMm,
        farEnd: geometry.farEnd,
        ...locationAllows(content, location),
      });
    else invalid.push(location.name || location.id);
  }
  return { infos, invalid };
}

/** Wie viele der (kürzesten) Fahrzeuge passen höchstens in die Gesamtlänge? */
function fitCount(vehicles: readonly SessionVehicle[], totalMm: number): number {
  let used = 0;
  let count = 0;
  for (const length of vehicles.map((vehicle) => vehicle.lengthMm).sort((a, b) => a - b)) {
    if (used + length > totalMm) break;
    used += length;
    count++;
  }
  return count;
}

export function setupCapacity(
  content: LayoutContent,
  system: TrackSystem,
  wagons: readonly SessionVehicle[],
  locomotives: readonly SessionVehicle[],
  traitCount: number,
): SetupCapacity {
  const { infos, invalid } = locationInfos(content, system);
  let wagonTrackMm = 0;
  let locomotiveTrackMm = 0;
  for (const info of infos.values()) {
    if (info.wagons) wagonTrackMm += info.usableMm;
    if (info.locomotives) locomotiveTrackMm += info.usableMm;
  }
  return {
    wagonTrackMm,
    locomotiveTrackMm,
    maxWagons: fitCount(wagons, wagonTrackMm),
    maxLocomotives: Math.min(fitCount(locomotives, locomotiveTrackMm), traitCount),
    invalidLocations: invalid,
  };
}

export function generateSetup(input: SetupInput): SetupResult {
  const { content, system, locomotiveCount, wagonCount, seed } = input;
  const { infos } = locationInfos(content, system);
  const capacity = setupCapacity(
    content,
    system,
    input.wagons,
    input.locomotives,
    input.traits.length,
  );
  const problems: string[] = [];
  if (capacity.invalidLocations.length > 0) {
    problems.push(`Standorte ohne gültige Länge: ${capacity.invalidLocations.join(', ')}.`);
  }
  if (wagonCount < 1) problems.push('Mindestens ein Wagen wird benötigt.');
  if (wagonCount > capacity.maxWagons) {
    problems.push(
      `${wagonCount} Wagen gewünscht, möglich sind ${capacity.maxWagons} (${input.wagons.length} vermessene Wagen, ${capacity.wagonTrackMm} mm Gleislänge für Wagen).`,
    );
  }
  if (locomotiveCount < 1) problems.push('Mindestens eine Lok wird benötigt.');
  if (locomotiveCount > capacity.maxLocomotives) {
    problems.push(
      `${locomotiveCount} Loks gewünscht, möglich sind ${capacity.maxLocomotives} (${input.locomotives.length} ausgewählte Loks, ${capacity.locomotiveTrackMm} mm Gleislänge für Loks, ${input.traits.length} Eigenschaften).`,
    );
  }
  if (problems.length > 0) return { status: 'insufficient', capacity, problems };

  const rng = createRng(seed);
  const attempts = input.maxAttempts ?? 50;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const locomotives = sample(rng, input.locomotives, locomotiveCount);
    const traits = sample(rng, input.traits, locomotiveCount);
    const wagons = sample(rng, input.wagons, wagonCount);
    const assigned = assignToLocations(rng, infos, [...wagons, ...locomotives]);
    if (!assigned) continue;
    const placements: Placement[] = [];
    for (const [locationId, info] of infos) {
      const here = assigned.get(locationId);
      if (here && here.length > 0) placements.push(...placeInLocation(rng, locationId, here, info));
    }
    const sessionLocomotives: SessionLocomotive[] = locomotives.map((locomotive, index) => ({
      vehicleId: locomotive.id,
      traitId: (traits[index] as SessionTrait).id,
    }));
    return {
      status: 'ok',
      setup: { seed, locomotives: sessionLocomotives, placements, compactedLocationIds: [] },
    };
  }
  return {
    status: 'noFit',
    message: `In ${attempts} Versuchen keine Aufstellung gefunden, bei der alle Fahrzeuge in die Nutzlänge ihrer Standorte passen. Weniger Wagen wählen oder kürzere Fahrzeuge zulassen.`,
  };
}

/**
 * Verteilt Fahrzeuge zufällig auf Standorte, die ihre Art erlauben und genug Restlänge haben.
 * Lange Fahrzeuge zuerst (bessere Packung), sonst zufällig. null, wenn eines nirgends passt.
 */
function assignToLocations(
  rng: Rng,
  infos: Map<string, LocationInfo>,
  vehicles: readonly SessionVehicle[],
): Map<string, SessionVehicle[]> | null {
  const remaining = new Map([...infos].map(([id, info]) => [id, info.usableMm]));
  const result = new Map<string, SessionVehicle[]>();
  const ordered = shuffle(rng, vehicles).sort((a, b) => b.lengthMm - a.lengthMm);
  for (const vehicle of ordered) {
    const candidates = [...infos].filter(
      ([id, info]) =>
        (vehicle.kind === 'locomotive' ? info.locomotives : info.wagons) &&
        (remaining.get(id) ?? 0) >= vehicle.lengthMm,
    );
    if (candidates.length === 0) return null;
    const [id] = candidates[Math.floor(rng() * candidates.length)] as [string, LocationInfo];
    remaining.set(id, (remaining.get(id) ?? 0) - vehicle.lengthMm);
    result.set(id, [...(result.get(id) ?? []), vehicle]);
  }
  return result;
}

/**
 * Fahrzeuge eines Standorts in zufälliger Reihenfolge lückenlos aufstellen: am Prellbock
 * anliegend bzw. ab der Zufahrt. Setzt voraus, dass die Gesamtlänge in die Nutzlänge passt.
 */
export function placeInLocation(
  rng: Rng,
  locationId: string,
  vehicles: readonly SessionVehicle[],
  info: Pick<LocationInfo, 'usableMm' | 'farEnd'>,
): Placement[] {
  const order = shuffle(rng, vehicles);
  const total = order.reduce((sum, vehicle) => sum + vehicle.lengthMm, 0);
  let offset = info.farEnd === 'buffer' ? Math.max(0, info.usableMm - total) : 0;
  return order.map((vehicle) => {
    const placement = { vehicleId: vehicle.id, locationId, slotId: '', offsetMm: offset };
    offset += vehicle.lengthMm;
    return placement;
  });
}

/** Fahrzeuge eines Standorts in Reihenfolge ab der Zufahrt (vorderster zuerst). */
export function placementsByLocation(placements: readonly Placement[]): Map<string, Placement[]> {
  const result = new Map<string, Placement[]>();
  for (const placement of [...placements].sort((a, b) => a.offsetMm - b.offsetMm)) {
    const list = result.get(placement.locationId) ?? [];
    list.push(placement);
    result.set(placement.locationId, list);
  }
  return result;
}
