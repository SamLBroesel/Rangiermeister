// Zielprädikate eines Auftrags (docs/Phase3-Rangiermodell.md). Folgen zählen ab der Zufahrt und
// betrachten nur Wagen; Loks dürfen überall in Standorten stehen. Zusätzlich gilt immer: Am Ende
// steht jedes Fahrzeug in einem Standort (sonst ist der Zustand in der App nicht abbildbar).
import {
  locoFree,
  locationSequence,
  wagonSequence,
  type ShuntingModel,
  type ShuntingState,
} from './state';

export type GoalCondition =
  /** Die ersten Wagen ab der Zufahrt sind genau diese, in dieser Reihenfolge. */
  | { kind: 'front'; locationId: string; wagonIds: string[] }
  /** Die letzten Wagen (zufahrtfern) sind genau diese, Reihenfolge ab Zufahrt. */
  | { kind: 'back'; locationId: string; wagonIds: string[] }
  /** Der Standort enthält genau diese Wagen in dieser Reihenfolge (leer = freiräumen). */
  | { kind: 'exact'; locationId: string; wagonIds: string[] }
  /** Der Standort enthält mindestens diese Wagen, Reihenfolge beliebig. */
  | { kind: 'contains'; locationId: string; wagonIds: string[] }
  /** Die ersten Wagen ab der Zufahrt sind genau diese, Reihenfolge beliebig (Zugbildner). */
  | { kind: 'frontSet'; locationId: string; wagonIds: string[] }
  /**
   * Der Standort enthält genau diese Wagen in einer anderen Reihenfolge als notOrder
   * (Umsetzprofi: Reihenfolge frei, muss sich vom Ausgang unterscheiden).
   */
  | { kind: 'reordered'; locationId: string; wagonIds: string[]; notOrder: string[] }
  /** Ein Fahrzeug (z. B. eine Lok) steht am Ende in einem dieser Standorte. */
  | { kind: 'vehicleIn'; vehicleId: string; locationIds: string[] };

type SequenceCondition = Exclude<GoalCondition, { kind: 'vehicleIn' }>;

export interface Goal {
  conditions: GoalCondition[];
}

function sequenceMismatch(sequence: readonly string[], condition: SequenceCondition): number {
  const wanted = condition.wagonIds;
  switch (condition.kind) {
    case 'front':
      return wanted.filter((id, index) => sequence[index] !== id).length;
    case 'back': {
      const offset = sequence.length - wanted.length;
      return wanted.filter((id, index) => offset < 0 || sequence[offset + index] !== id).length;
    }
    case 'exact': {
      const misplaced = wanted.filter((id, index) => sequence[index] !== id).length;
      return misplaced + Math.max(0, sequence.length - wanted.length);
    }
    case 'contains':
      return wanted.filter((id) => !sequence.includes(id)).length;
    case 'frontSet': {
      const head = sequence.slice(0, wanted.length);
      return wanted.filter((id) => !head.includes(id)).length;
    }
    case 'reordered': {
      const missing = wanted.filter((id) => !sequence.includes(id)).length;
      const extra = Math.max(0, sequence.length - wanted.length);
      if (missing + extra > 0) return missing + extra;
      return sequence.join(',') === condition.notOrder.join(',') ? 1 : 0;
    }
  }
}

/** Fahrzeuge außerhalb von Standorten und Wagen auf Gleisen nur für Loks (nur Wendehalt). */
function strayVehicles(model: ShuntingModel, state: ShuntingState): number {
  let count = 0;
  model.network.segments.forEach((segment, index) => {
    const list = state.segments[index] ?? [];
    if (segment.locationId === null) count += list.length;
    else if (!segment.wagonsAllowed) {
      count += list.filter((id) => model.vehicles.get(id)?.kind === 'wagon').length;
    }
  });
  return count;
}

export function conditionMismatch(
  model: ShuntingModel,
  state: ShuntingState,
  condition: GoalCondition,
): number {
  if (condition.kind === 'vehicleIn') {
    return condition.locationIds.some((id) =>
      locationSequence(model, state, id).includes(condition.vehicleId),
    )
      ? 0
      : 1;
  }
  return sequenceMismatch(wagonSequence(model, state, condition.locationId), condition);
}

/** Schätzwert für die Suche: Zahl der falsch stehenden Zielpositionen (nicht zulässig im Sinne
 * von A*, daher wird mit ihm keine Kürzeste-Lösung-Aussage getroffen). */
export function goalDistance(model: ShuntingModel, state: ShuntingState, goal: Goal): number {
  let distance = strayVehicles(model, state);
  for (const condition of goal.conditions) distance += conditionMismatch(model, state, condition);
  return distance;
}

export function goalSatisfied(model: ShuntingModel, state: ShuntingState, goal: Goal): boolean {
  if (strayVehicles(model, state) > 0) return false;
  return goal.conditions.every((condition) => conditionMismatch(model, state, condition) === 0);
}

/** Eindeutige Signatur eines Ziels (Dubletten erkennen). */
export function goalSignature(goal: Goal): string {
  return goal.conditions
    .map((condition) =>
      condition.kind === 'vehicleIn'
        ? `vehicleIn:${condition.vehicleId}:${condition.locationIds.join(',')}`
        : `${condition.kind}:${condition.locationId}:${condition.wagonIds.join(',')}${condition.kind === 'reordered' ? `!${condition.notOrder.join(',')}` : ''}`,
    )
    .sort()
    .join(';');
}

/** Loks, zwischen denen und jeder Zufahrt ihres Abschnitts Wagen stehen. */
export function trappedLocos(model: ShuntingModel, state: ShuntingState): string[] {
  return [...model.vehicles.values()]
    .filter((vehicle) => vehicle.kind === 'locomotive')
    .map((vehicle) => vehicle.id)
    .filter(
      (id) =>
        state.segments.some((list) => list.includes(id)) &&
        !locoFree(model, state.segments, id, new Set()),
    );
}

/**
 * Am Ende eines Auftrags ist keine Lok eingesperrt. Ausgenommen sind nur Loks, die nicht gefahren
 * sind und schon zu Beginn eingesperrt waren (die Aufgabe hat sie nicht eingesperrt).
 * Ergebnis: die erste neu eingesperrte Lok oder null.
 */
export function newlyTrappedLoco(
  model: ShuntingModel,
  start: ShuntingState,
  final: ShuntingState,
  movingLocoIds: readonly string[],
): string | null {
  const before = new Set(trappedLocos(model, start).filter((id) => !movingLocoIds.includes(id)));
  return trappedLocos(model, final).find((id) => !before.has(id)) ?? null;
}

/**
 * Wagen, die vor Zielwagen im Weg stehen: In ihrem Standort zwischen Zielwagen und Zufahrt (müssen
 * weg, damit der Zielwagen heraus kann), und am Ziel Wagen, die die geforderten Plätze belegen.
 */
function blockers(
  model: ShuntingModel,
  state: ShuntingState,
  condition: SequenceCondition,
): number {
  const wanted = new Set(condition.wagonIds);
  const target = locationSequence(model, state, condition.locationId).filter(
    (id) => model.vehicles.get(id)?.kind === 'wagon',
  );
  const inTarget = new Set(target);
  const blocking = new Set<string>();
  // Ziel belegt: bei „vorne“ fremde Wagen auf den vorderen Plätzen, bei „hinten“ und „genau“
  // fremde Wagen, hinter oder vor denen die Zielwagen stehen müssen.
  if (condition.kind === 'front' || condition.kind === 'frontSet') {
    for (const id of target.slice(0, condition.wagonIds.length)) {
      if (!wanted.has(id)) blocking.add(id);
    }
  } else if (condition.kind === 'exact' || condition.kind === 'reordered') {
    for (const id of target) if (!wanted.has(id)) blocking.add(id);
  } else if (condition.kind === 'back') {
    const firstWanted = target.findIndex((id) => wanted.has(id));
    // Fehlt der Zielwagen noch, steht jeder Wagen dort tiefer als sein künftiger Platz.
    for (const id of target.slice(firstWanted < 0 ? 0 : firstWanted)) {
      if (!wanted.has(id)) blocking.add(id);
    }
  }
  // Zielwagen außerhalb des Ziels: was davor zur Zufahrt steht, muss mit oder weg.
  for (const [locationId] of model.network.locations) {
    if (locationId === condition.locationId) continue;
    const sequence = locationSequence(model, state, locationId);
    const deepest = sequence.reduce((last, id, index) => (wanted.has(id) ? index : last), -1);
    if (deepest < 0) continue;
    for (const id of sequence.slice(0, deepest)) {
      if (!wanted.has(id) && !inTarget.has(id) && model.vehicles.get(id)?.kind === 'wagon') {
        blocking.add(id);
      }
    }
  }
  return blocking.size;
}

/**
 * Genauerer Schätzwert für die gerichtete Suche: falsch stehende Zielpositionen plus Wagen, die
 * dabei im Weg stehen (nicht zulässig im Sinne von A*; keine Kürzeste-Aussage damit).
 */
export function goalEstimate(model: ShuntingModel, state: ShuntingState, goal: Goal): number {
  let distance = strayVehicles(model, state);
  for (const condition of goal.conditions) {
    const mismatch = conditionMismatch(model, state, condition);
    distance += mismatch;
    if (mismatch > 0 && condition.kind !== 'vehicleIn') {
      distance += blockers(model, state, condition);
    }
  }
  return distance;
}

/**
 * Vorbereitete Form von goalEstimate für die Suche (gleiches Ergebnis, ohne wiederholtes
 * Nachschlagen und Kopieren): einmal je Suche erzeugen, dann je Zustand aufrufen.
 */
export function goalEstimator(model: ShuntingModel, goal: Goal): (state: ShuntingState) => number {
  const { network } = model;
  const isWagon = new Set(
    [...model.vehicles.values()].filter((v) => v.kind === 'wagon').map((v) => v.id),
  );
  const segmentFlags = network.segments.map((segment) =>
    segment.locationId === null ? 2 : segment.wagonsAllowed ? 0 : 1,
  );
  const locations = [...network.locations].map(([id, info]) => ({
    id,
    index: network.segmentIndex.get(info.segmentId) ?? -1,
    fromA: info.accessEnd === 'a',
  }));
  const locationOf = new Map(locations.map((location) => [location.id, location]));
  /** Wagen eines Standorts ab der Zufahrt. */
  const wagonsAt = (state: ShuntingState, locationId: string): string[] => {
    const location = locationOf.get(locationId);
    const list = location ? state.segments[location.index] : undefined;
    if (!location || !list) return [];
    const result: string[] = [];
    if (location.fromA) {
      for (const id of list) if (isWagon.has(id)) result.push(id);
    } else {
      for (let i = list.length - 1; i >= 0; i--) {
        const id = list[i] ?? '';
        if (isWagon.has(id)) result.push(id);
      }
    }
    return result;
  };
  const conditions = goal.conditions.map((condition) => ({
    condition,
    wanted: new Set(condition.kind === 'vehicleIn' ? [] : condition.wagonIds),
  }));
  return (state) => {
    let distance = 0;
    state.segments.forEach((list, index) => {
      const flag = segmentFlags[index];
      if (flag === 2) distance += list.length;
      else if (flag === 1) for (const id of list) if (isWagon.has(id)) distance += 1;
    });
    for (const { condition, wanted } of conditions) {
      if (condition.kind === 'vehicleIn') {
        const inside = condition.locationIds.some((id) => {
          const location = locationOf.get(id) ?? shuntingPositionLocation(model, id);
          return location
            ? (state.segments[location.index] ?? []).includes(condition.vehicleId)
            : false;
        });
        if (!inside) distance += 1;
        continue;
      }
      const target = wagonsAt(state, condition.locationId);
      const mismatch = sequenceMismatch(target, condition);
      if (mismatch === 0) continue;
      distance += mismatch;
      const blocking = new Set<string>();
      if (condition.kind === 'front' || condition.kind === 'frontSet') {
        const end = Math.min(target.length, condition.wagonIds.length);
        for (let i = 0; i < end; i++) {
          const id = target[i] ?? '';
          if (!wanted.has(id)) blocking.add(id);
        }
      } else if (condition.kind === 'exact' || condition.kind === 'reordered') {
        for (const id of target) if (!wanted.has(id)) blocking.add(id);
      } else if (condition.kind === 'back') {
        const firstWanted = target.findIndex((id) => wanted.has(id));
        for (let i = firstWanted < 0 ? 0 : firstWanted; i < target.length; i++) {
          const id = target[i] ?? '';
          if (!wanted.has(id)) blocking.add(id);
        }
      }
      const inTarget = new Set(target);
      for (const location of locations) {
        if (location.id === condition.locationId) continue;
        const list = state.segments[location.index] ?? [];
        // Ab der Zufahrt bis zum tiefsten Zielwagen: fremde Wagen stehen im Weg.
        const n = list.length;
        let deepest = -1;
        for (let k = 0; k < n; k++) {
          const id = list[location.fromA ? k : n - 1 - k] ?? '';
          if (wanted.has(id)) deepest = k;
        }
        for (let k = 0; k < deepest; k++) {
          const id = list[location.fromA ? k : n - 1 - k] ?? '';
          if (!wanted.has(id) && !inTarget.has(id) && isWagon.has(id)) blocking.add(id);
        }
      }
      distance += blocking.size;
    }
    return distance;
  };
}

function shuntingPositionLocation(model: ShuntingModel, id: string): { index: number } | undefined {
  const info = model.network.shuntingPositions.get(id);
  const index = info ? model.network.segmentIndex.get(info.segmentId) : undefined;
  return index === undefined ? undefined : { index };
}
