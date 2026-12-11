// Zufälliger Spielaufbau (docs/Spielregeln.md, Vorbereitung). Reine Funktion ohne UI und Speicher:
// gleicher Seed und gleiche Eingaben ergeben dieselbe Aufstellung.
//
// - Loks: locomotiveCount unterschiedliche Loks, je eine zufällige Eigenschaft (ohne Zurücklegen).
// - Wagen: ohne Zurücklegen nach Achszahl gewichtet (Anteil zweiachsig, Rest übrige); ist eine
//   Kategorie leer, wird aus der anderen gezogen.
// - Positionen: zufällige, eindeutige Stellplätze; Lokstellplätze getrennt von Wagenstellplätzen.
// - Länge: Je Standort müssen alle Fahrzeuge in Stellplatzreihenfolge in die Nutzlänge passen. Passt
//   es an den Stellplätzen nicht, werden Lücken unter Erhalt der Reihenfolge geschlossen. Passt es
//   auch dann nicht, wird neu gezogen (begrenzte Versuche).
// - Zu wenige Fahrzeuge oder Plätze werden nie stillschweigend ausgeglichen: Ergebnis
//   „insufficient“ mit der größtmöglichen Zahl, die die UI ausdrücklich anbietet.
import { createRng, randomInt, sample, shuffle, type Rng } from '../domain/random';
import type {
  Placement,
  SessionLocomotive,
  SessionTrait,
  SessionVehicle,
  Setup,
} from '../domain/session/session';
import type { TrackSystem } from '../domain/track/catalog';
import type { LayoutContent, LayoutSlot } from '../domain/track/layout';
import { locationGeometry, type FarEnd } from '../domain/track/locationGeometry';

export interface SetupInput {
  content: LayoutContent;
  system: TrackSystem;
  /** Zur Auswahl stehende Loks (vom Benutzer gewählt, einsatzbereit, vermessen). */
  locomotives: readonly SessionVehicle[];
  wagons: readonly SessionVehicle[];
  traits: readonly SessionTrait[];
  locomotiveCount: number;
  wagonCount: number;
  twoAxleShare: number;
  seed: number;
  maxAttempts?: number;
}

export interface SetupCapacity {
  wagonSlots: number;
  locomotiveSlots: number;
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
}

function locationInfos(content: LayoutContent, system: TrackSystem) {
  const infos = new Map<string, LocationInfo>();
  const invalid: string[] = [];
  for (const location of content.locations) {
    const geometry = locationGeometry(content, system, location);
    if (geometry.status === 'ok')
      infos.set(location.id, { usableMm: geometry.usableMm, farEnd: geometry.farEnd });
    else invalid.push(location.name || location.id);
  }
  return { infos, invalid };
}

function usableSlots(
  content: LayoutContent,
  infos: Map<string, LocationInfo>,
  role: LayoutSlot['role'],
) {
  return content.slots.filter((slot) => {
    const info = infos.get(slot.locationId);
    return slot.role === role && info !== undefined && slot.offsetMm < info.usableMm;
  });
}

export function setupCapacity(
  content: LayoutContent,
  system: TrackSystem,
  wagonCount: number,
  locomotiveCount: number,
  traitCount: number,
): SetupCapacity {
  const { infos, invalid } = locationInfos(content, system);
  const wagonSlots = usableSlots(content, infos, 'wagon').length;
  const locomotiveSlots = usableSlots(content, infos, 'locomotive').length;
  return {
    wagonSlots,
    locomotiveSlots,
    maxWagons: Math.min(wagonCount, wagonSlots),
    maxLocomotives: Math.min(locomotiveCount, locomotiveSlots, traitCount),
    invalidLocations: invalid,
  };
}

/** Wagen nach Achszahl gewichtet ziehen, ohne Zurücklegen. */
export function drawWagons(
  rng: Rng,
  wagons: readonly SessionVehicle[],
  count: number,
  twoAxleShare: number,
): SessionVehicle[] {
  const twoAxle = wagons.filter((wagon) => wagon.axles === 2);
  const other = wagons.filter((wagon) => wagon.axles !== 2);
  const drawn: SessionVehicle[] = [];
  while (drawn.length < count && (twoAxle.length > 0 || other.length > 0)) {
    const wantTwo = rng() < twoAxleShare;
    const pool =
      (wantTwo ? twoAxle : other).length > 0
        ? wantTwo
          ? twoAxle
          : other
        : wantTwo
          ? other
          : twoAxle;
    const [picked] = pool.splice(randomInt(rng, pool.length), 1);
    if (picked) drawn.push(picked);
  }
  return drawn;
}

interface Entry {
  vehicle: SessionVehicle;
  slot: LayoutSlot;
}

/**
 * Fahrzeuge eines Standorts platzieren: zuerst an ihren Stellplätzen (ein Fahrzeug rückt nur nach
 * hinten, wenn das vorherige länger ist), sonst lückenlos unter Erhalt der Reihenfolge – am
 * Prellbock anliegend bzw. ab der Zufahrt. null, wenn die Nutzlänge nicht reicht.
 */
export function placeInLocation(
  entries: readonly Entry[],
  info: LocationInfo,
): { placements: Placement[]; compacted: boolean } | null {
  const sorted = [...entries].sort(
    (a, b) => a.slot.offsetMm - b.slot.offsetMm || a.slot.index - b.slot.index,
  );
  const atSlots: Placement[] = [];
  let end = 0;
  let fits = true;
  for (const { vehicle, slot } of sorted) {
    const start = Math.max(slot.offsetMm, end);
    if (start + vehicle.lengthMm > info.usableMm) {
      fits = false;
      break;
    }
    atSlots.push({
      vehicleId: vehicle.id,
      locationId: slot.locationId,
      slotId: slot.id,
      offsetMm: start,
    });
    end = start + vehicle.lengthMm;
  }
  if (fits) return { placements: atSlots, compacted: false };

  const total = sorted.reduce((sum, { vehicle }) => sum + vehicle.lengthMm, 0);
  if (total > info.usableMm) return null;
  let offset = info.farEnd === 'buffer' ? info.usableMm - total : 0;
  const compacted = sorted.map(({ vehicle, slot }) => {
    const placement = {
      vehicleId: vehicle.id,
      locationId: slot.locationId,
      slotId: slot.id,
      offsetMm: offset,
    };
    offset += vehicle.lengthMm;
    return placement;
  });
  return { placements: compacted, compacted: true };
}

export function generateSetup(input: SetupInput): SetupResult {
  const { content, system, locomotiveCount, wagonCount, twoAxleShare, seed } = input;
  const { infos } = locationInfos(content, system);
  const capacity = setupCapacity(
    content,
    system,
    input.wagons.length,
    input.locomotives.length,
    input.traits.length,
  );
  const problems: string[] = [];
  if (capacity.invalidLocations.length > 0) {
    problems.push(`Standorte ohne gültige Länge: ${capacity.invalidLocations.join(', ')}.`);
  }
  if (wagonCount < 1) problems.push('Mindestens ein Wagen wird benötigt.');
  if (wagonCount > capacity.maxWagons) {
    problems.push(
      `${wagonCount} Wagen gewünscht, möglich sind ${capacity.maxWagons} (${input.wagons.length} vermessene Wagen, ${capacity.wagonSlots} Wagenstellplätze).`,
    );
  }
  if (locomotiveCount < 1) problems.push('Mindestens eine Lok wird benötigt.');
  if (locomotiveCount > capacity.maxLocomotives) {
    problems.push(
      `${locomotiveCount} Loks gewünscht, möglich sind ${capacity.maxLocomotives} (${input.locomotives.length} ausgewählte Loks, ${capacity.locomotiveSlots} Lokstellplätze, ${input.traits.length} Eigenschaften).`,
    );
  }
  if (problems.length > 0) return { status: 'insufficient', capacity, problems };

  const rng = createRng(seed);
  const wagonSlots = usableSlots(content, infos, 'wagon');
  const locomotiveSlots = usableSlots(content, infos, 'locomotive');
  const attempts = input.maxAttempts ?? 50;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const locomotives = sample(rng, input.locomotives, locomotiveCount);
    const traits = sample(rng, input.traits, locomotiveCount);
    const wagons = drawWagons(rng, input.wagons, wagonCount, twoAxleShare);
    const entries: Entry[] = [
      ...shuffle(rng, wagonSlots)
        .slice(0, wagons.length)
        .map((slot, index) => ({ vehicle: wagons[index] as SessionVehicle, slot })),
      ...shuffle(rng, locomotiveSlots)
        .slice(0, locomotives.length)
        .map((slot, index) => ({ vehicle: locomotives[index] as SessionVehicle, slot })),
    ];
    const placements: Placement[] = [];
    const compactedLocationIds: string[] = [];
    let ok = true;
    for (const [locationId, info] of infos) {
      const here = entries.filter((entry) => entry.slot.locationId === locationId);
      if (here.length === 0) continue;
      const placed = placeInLocation(here, info);
      if (!placed) {
        ok = false;
        break;
      }
      placements.push(...placed.placements);
      if (placed.compacted) compactedLocationIds.push(locationId);
    }
    if (!ok) continue;
    const sessionLocomotives: SessionLocomotive[] = locomotives.map((locomotive, index) => ({
      vehicleId: locomotive.id,
      traitId: (traits[index] as SessionTrait).id,
    }));
    return {
      status: 'ok',
      setup: { seed, locomotives: sessionLocomotives, placements, compactedLocationIds },
    };
  }
  return {
    status: 'noFit',
    message: `In ${attempts} Versuchen keine Aufstellung gefunden, bei der alle Fahrzeuge in die Nutzlänge ihrer Standorte passen. Weniger Wagen wählen oder kürzere Fahrzeuge zulassen.`,
  };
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
