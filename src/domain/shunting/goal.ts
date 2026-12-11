// Zielprädikate eines Auftrags (docs/Phase3-Rangiermodell.md). Folgen zählen ab der Zufahrt und
// betrachten nur Wagen; Loks dürfen überall in Standorten stehen. Zusätzlich gilt immer: Am Ende
// steht jedes Fahrzeug in einem Standort (sonst ist der Zustand in der App nicht abbildbar).
import { wagonSequence, type ShuntingModel, type ShuntingState } from './state';

export type GoalCondition =
  /** Die ersten Wagen ab der Zufahrt sind genau diese, in dieser Reihenfolge. */
  | { kind: 'front'; locationId: string; wagonIds: string[] }
  /** Die letzten Wagen (zufahrtfern) sind genau diese, Reihenfolge ab Zufahrt. */
  | { kind: 'back'; locationId: string; wagonIds: string[] }
  /** Der Standort enthält genau diese Wagen in dieser Reihenfolge (leer = freiräumen). */
  | { kind: 'exact'; locationId: string; wagonIds: string[] }
  /** Der Standort enthält mindestens diese Wagen, Reihenfolge beliebig. */
  | { kind: 'contains'; locationId: string; wagonIds: string[] };

export interface Goal {
  conditions: GoalCondition[];
}

function conditionMismatch(sequence: readonly string[], condition: GoalCondition): number {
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
  }
}

function strayVehicles(model: ShuntingModel, state: ShuntingState): number {
  let count = 0;
  model.network.segments.forEach((segment, index) => {
    if (segment.locationId === null) count += state.segments[index]?.length ?? 0;
  });
  return count;
}

/** Schätzwert für die Suche: Zahl der falsch stehenden Zielpositionen (nicht zulässig im Sinne
 * von A*, daher wird mit ihm keine Kürzeste-Lösung-Aussage getroffen). */
export function goalDistance(model: ShuntingModel, state: ShuntingState, goal: Goal): number {
  let distance = strayVehicles(model, state);
  for (const condition of goal.conditions) {
    distance += conditionMismatch(wagonSequence(model, state, condition.locationId), condition);
  }
  return distance;
}

export function goalSatisfied(model: ShuntingModel, state: ShuntingState, goal: Goal): boolean {
  if (strayVehicles(model, state) > 0) return false;
  return goal.conditions.every(
    (condition) =>
      conditionMismatch(wagonSequence(model, state, condition.locationId), condition) === 0,
  );
}

/** Eindeutige Signatur eines Ziels (Dubletten erkennen). */
export function goalSignature(goal: Goal): string {
  return goal.conditions
    .map((condition) => `${condition.kind}:${condition.locationId}:${condition.wagonIds.join(',')}`)
    .sort()
    .join(';');
}
