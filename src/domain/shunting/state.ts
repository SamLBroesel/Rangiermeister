// Rangierzustand und Fahrten im digitalen Modell (docs/Phase3-Rangiermodell.md).
//
// Zustand: je Abschnitt die geordnete Fahrzeugfolge von Ende a nach Ende b. Positionen innerhalb
// eines Abschnitts werden nicht in mm geführt, sondern nur Reihenfolge und Gesamtlänge (die
// Fahrzeuge lassen sich im Abschnitt zusammenschieben).
//
// Fahrt: Eine Lok verlässt ihren Abschnitt über ein Ende. Alle Fahrzeuge zwischen Lok und diesem
// Ende schiebt sie mit (sie stehen im Weg), dahinter nimmt sie 0…n gekuppelte Wagen mit. Der
// gesamte Verband fährt über eine Fahrstraße (durchfahrene Abschnitte müssen frei sein) und steht
// danach vollständig im Zielabschnitt. Andere Loks werden nicht geschleppt.
//
// Regeln vom 15.12.2026:
// - Stehen zwischen der Lok und dem Ausfahrende nur andere Loks, gilt sie als frei: Die anderen
//   Loks machen Platz und stehen danach wieder im Gleis. Dieses Umparken gehört nicht zum Auftrag
//   und wird nicht als Fahrt gezählt. Steht auch nur ein Wagen dazwischen, geht das nicht.
// - Wendehalt: Eine Fahrt darf auf einem Gleis ohne Standort oder (mit Wagen) auf einem Gleis nur
//   für Loks anhalten, um die Richtung zu wechseln, wenn der ganze Verband dort hinter die Weiche
//   passt und das Gleis leer ist. Danach muss derselbe Verband vollständig weiterfahren; enden
//   oder etwas abstellen darf er dort nicht.
import type { Placement, SessionVehicle } from '../session/session';
import { routeKey, type End, type Network, type NetworkRoute } from './network';

export interface ShuntingState {
  /** Je Abschnitt (Index wie network.segments) die Fahrzeug-IDs von Ende a nach Ende b. */
  segments: string[][];
}

export interface Move {
  locoId: string;
  fromSegment: string;
  exitEnd: End;
  /** Hinter der Lok mitgenommene Wagen (vor der Lok stehende werden immer geschoben). */
  pulled: number;
  toSegment: string;
  entryEnd: End;
  via: string[];
  steps: NetworkRoute['steps'];
}

export interface VehicleInfo {
  id: string;
  kind: 'locomotive' | 'wagon';
  lengthMm: number;
}

export interface ShuntingModel {
  network: Network;
  vehicles: Map<string, VehicleInfo>;
}

export function createModel(network: Network, vehicles: readonly SessionVehicle[]): ShuntingModel {
  return {
    network,
    vehicles: new Map(
      vehicles.map((vehicle) => [
        vehicle.id,
        { id: vehicle.id, kind: vehicle.kind, lengthMm: vehicle.lengthMm },
      ]),
    ),
  };
}

export class ShuntingStateError extends Error {}

/** Zustand aus bestätigten Stellplätzen: je Standort nach Abstand von der Zufahrt geordnet. */
export function stateFromPlacements(
  model: ShuntingModel,
  placements: readonly Placement[],
): ShuntingState {
  const segments: string[][] = model.network.segments.map(() => []);
  const byLocation = new Map<string, Placement[]>();
  for (const placement of placements) {
    byLocation.set(placement.locationId, [
      ...(byLocation.get(placement.locationId) ?? []),
      placement,
    ]);
  }
  for (const [locationId, entries] of byLocation) {
    const location = model.network.locations.get(locationId);
    const index = location ? model.network.segmentIndex.get(location.segmentId) : undefined;
    if (!location || index === undefined) {
      throw new ShuntingStateError(`Standort ${locationId} ist im Rangiermodell nicht abbildbar.`);
    }
    const fromAccess = [...entries]
      .sort((a, b) => a.offsetMm - b.offsetMm)
      .map((entry) => entry.vehicleId);
    segments[index] = location.accessEnd === 'a' ? fromAccess : fromAccess.reverse();
  }
  return { segments };
}

/**
 * Abschnitt, auf dem gerade ein Verband zum Wenden hält (oder -1): ein Gleis ohne Standort mit
 * Fahrzeugen oder ein Gleis nur für Loks mit Wagen. Abstellen ist dort nie erlaubt, daher ist das
 * am Zustand allein erkennbar.
 */
export function turnSegment(model: ShuntingModel, state: ShuntingState): number {
  return model.network.segments.findIndex((segment, index) => {
    const list = state.segments[index] ?? [];
    if (list.length === 0) return false;
    if (segment.locationId === null) return true;
    return !segment.wagonsAllowed && list.some((id) => model.vehicles.get(id)?.kind === 'wagon');
  });
}

export function stateKey(state: ShuntingState): string {
  return state.segments.map((list) => list.join(',')).join('|');
}

/** Fahrzeugfolge eines Standorts ab der Zufahrt. */
export function locationSequence(
  model: ShuntingModel,
  state: ShuntingState,
  locationId: string,
): string[] {
  const location = model.network.locations.get(locationId);
  const index = location ? model.network.segmentIndex.get(location.segmentId) : undefined;
  if (!location || index === undefined) return [];
  const list = state.segments[index] ?? [];
  return location.accessEnd === 'a' ? [...list] : [...list].reverse();
}

export function wagonSequence(
  model: ShuntingModel,
  state: ShuntingState,
  locationId: string,
): string[] {
  return locationSequence(model, state, locationId).filter(
    (id) => model.vehicles.get(id)?.kind === 'wagon',
  );
}

function lengthOf(model: ShuntingModel, ids: readonly string[]): number {
  let sum = 0;
  for (const id of ids) sum += model.vehicles.get(id)?.lengthMm ?? 0;
  return sum;
}

export interface MoveOption {
  move: Move;
  next: ShuntingState;
  /** Bewegte Wagen (geschoben und gezogen), in Fahrtrichtung. */
  wagons: string[];
  /** Wagen hinter der Lok, die sie hätte ziehen können (zusammenhängende Gruppe). */
  pullable: number;
}

/** Alle in diesem Zustand möglichen Fahrten der angegebenen Loks, in fester Reihenfolge. */
/**
 * Ist die Lok frei (Regel des Anwenders, 15.12.2026)? Sie muss zu mindestens einer Zufahrt ihres
 * Abschnitts (Ende ohne Prellbock, mit Fahrweg) frei sein: Dazwischen stehen nur andere Loks (die
 * fahren selbst weg) oder Wagen, die sie gerade bewegt (moved). Auch am Prellbock ist sie
 * eingesperrt, wenn Wagen zwischen ihr und der Zufahrt stehen. Während einer Fahrt ist das immer
 * erfüllt (sie fährt über eine Zufahrt ein); entscheidend ist der Endzustand eines Auftrags.
 */
export function locoFree(
  model: ShuntingModel,
  segments: readonly (readonly string[])[],
  locoId: string,
  moved: ReadonlySet<string>,
): boolean {
  const index = segments.findIndex((list) => list.includes(locoId));
  const segment = model.network.segments[index];
  const list = segments[index];
  if (!segment || !list) return false;
  const position = list.indexOf(locoId);
  const passable = (id: string) => moved.has(id) || model.vehicles.get(id)?.kind !== 'wagon';
  return (['a', 'b'] as const).some(
    (end) =>
      !segment.deadEnd[end] &&
      (model.network.routes.get(routeKey(segment.id, end)) ?? []).length > 0 &&
      (end === 'a' ? list.slice(0, position) : list.slice(position + 1)).every(passable),
  );
}

export function possibleMoves(
  model: ShuntingModel,
  state: ShuntingState,
  locoIds: readonly string[],
): MoveOption[] {
  const result: MoveOption[] = [];
  const { network } = model;
  const turning = turnSegment(model, state);
  const isWagon = (id: string) => model.vehicles.get(id)?.kind === 'wagon';
  for (const locoId of locoIds) {
    const segmentIndex = state.segments.findIndex((list) => list.includes(locoId));
    // Nach einem Wendehalt fährt nur der haltende Verband weiter, und zwar vollständig.
    if (turning >= 0 && segmentIndex !== turning) continue;
    const segment = network.segments[segmentIndex];
    const list = state.segments[segmentIndex];
    if (!segment || !list) continue;
    const position = list.indexOf(locoId);
    for (const exitEnd of ['a', 'b'] as const) {
      if (segment.deadEnd[exitEnd]) continue;
      const routes = network.routes.get(routeKey(segment.id, exitEnd)) ?? [];
      if (routes.length === 0) continue;
      // Vor der Lok (Richtung Ausfahrt), vorderstes Fahrzeug zuerst; dahinter, nächstes zuerst.
      const ahead = exitEnd === 'b' ? list.slice(position + 1).reverse() : list.slice(0, position);
      const behind = exitEnd === 'b' ? list.slice(0, position).reverse() : list.slice(position + 1);
      // Nur Loks davor: sie machen Platz und bleiben im Gleis. Wagen und Loks gemischt: gesperrt.
      const bypass = ahead.length > 0 && ahead.every((id) => !isWagon(id));
      if (!bypass && ahead.some((id) => !isWagon(id))) continue;
      const pushed = bypass ? [] : ahead;
      let maxPulled = 0;
      while (maxPulled < behind.length && isWagon(behind[maxPulled] ?? '')) {
        maxPulled += 1;
      }
      for (let pulled = 0; pulled <= maxPulled; pulled += 1) {
        // Vom Wendehalt geht es nur mit allem weiter, was dort steht.
        if (turning >= 0 && pulled !== behind.length) continue;
        // Verband in Fahrtrichtung: vorderstes Fahrzeug zuerst.
        const consist = [...pushed, locoId, ...behind.slice(0, pulled)];
        const consistLength = lengthOf(model, consist);
        const moving = new Set(consist);
        const remaining = list.filter((id) => !moving.has(id));
        for (const route of routes) {
          const targetIndex = network.segmentIndex.get(route.toSegment);
          const target = targetIndex === undefined ? undefined : network.segments[targetIndex];
          const targetList = targetIndex === undefined ? undefined : state.segments[targetIndex];
          if (!target || !targetList || targetIndex === undefined) continue;
          if (
            route.via.some(
              (id) => (state.segments[network.segmentIndex.get(id) ?? -1] ?? []).length > 0,
            )
          ) {
            continue;
          }
          if (lengthOf(model, targetList) + consistLength > target.capacityMm) continue;
          // Gleis ohne Standort oder Gleis nur für Loks mit Wagen: nur Wendehalt auf leerem Gleis.
          const turn = target.locationId === null || (!target.wagonsAllowed && consist.length > 1);
          if (turn && targetList.length > 0) continue;
          const segments = state.segments.slice();
          segments[segmentIndex] = remaining;
          // Einfahrt über Ende a: das vorderste Fahrzeug steht am tiefsten (Richtung b).
          segments[targetIndex] =
            route.entryEnd === 'a'
              ? [...[...consist].reverse(), ...targetList]
              : [...targetList, ...consist];
          result.push({
            move: {
              locoId,
              fromSegment: segment.id,
              exitEnd,
              pulled,
              toSegment: route.toSegment,
              entryEnd: route.entryEnd,
              via: route.via,
              steps: route.steps,
            },
            next: { segments },
            wagons: consist.filter((id) => id !== locoId),
            pullable: maxPulled,
          });
        }
      }
    }
  }
  return result;
}
