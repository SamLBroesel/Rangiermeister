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
