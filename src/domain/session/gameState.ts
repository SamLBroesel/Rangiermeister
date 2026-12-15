// Spielablauf (Phase 5): bestätigter Anlagenzustand als Folge je Standort, Prüfung erfasster
// Zustände, Zielprüfung in Worten und Spielendebedingungen.
import type { Goal, GoalCondition } from '../shunting/goal';
import { conditionMismatch, goalSatisfied } from '../shunting/goal';
import { applyMove } from '../shunting/describe';
import {
  locationSequence,
  positionOf,
  shuntingPositionOf,
  type Move,
  type ShuntingModel,
  type ShuntingState,
} from '../shunting/state';
import type { LayoutContent } from '../track/layout';
import type { Placement, Session } from './session';

export type GameMode = 'solo' | 'free' | 'alternating' | 'cooperative' | 'scenario';

export const gameModeLabels: Record<GameMode, string> = {
  solo: 'Solo',
  free: 'Freier Betrieb',
  alternating: 'Abwechselnd',
  cooperative: 'Kooperativ',
  scenario: 'Szenario',
};

/** Abwechselnd: Spieler am Zug wechselt nach jedem erledigten Auftrag (Entwurf). */
export function currentPlayer(
  mode: GameMode,
  players: readonly string[] | undefined,
  completedOrders: number,
): string | null {
  if (mode !== 'alternating' || !players || players.length === 0) return null;
  return players[completedOrders % players.length] ?? null;
}

/** Spielende eines Betriebstags: Szenario (alle Schritte) oder konfigurierte Bedingung. */
export function sessionEndStatus(
  session: Session,
  completedOrders: number,
  now: number,
): EndStatus {
  if (session.scenario) {
    const { progress, steps } = session.scenario;
    return {
      reached: progress >= steps.length,
      progress: `${progress} von ${steps.length} Szenarioaufträgen`,
    };
  }
  return endStatus(session.settings.endCondition, completedOrders, session.confirmedAt, now);
}

export type EndCondition =
  { kind: 'free' } | { kind: 'orders'; count: number } | { kind: 'duration'; minutes: number };

export function endConditionLabel(end: EndCondition | undefined): string {
  if (!end || end.kind === 'free') return 'Spielende frei';
  if (end.kind === 'orders') return `Spielende nach ${end.count} erledigten Aufträgen`;
  return `Spielende nach ${end.minutes} Minuten`;
}

export interface EndStatus {
  reached: boolean;
  /** Fortschritt in Worten, z. B. „2 von 5 Aufträgen erledigt“. */
  progress: string | null;
}

export function endStatus(
  end: EndCondition | undefined,
  completedOrders: number,
  confirmedAt: string | null,
  now: number,
): EndStatus {
  if (!end || end.kind === 'free') return { reached: false, progress: null };
  if (end.kind === 'orders') {
    return {
      reached: completedOrders >= end.count,
      progress: `${completedOrders} von ${end.count} Aufträgen erledigt`,
    };
  }
  const start = confirmedAt ? Date.parse(confirmedAt) : now;
  const remaining = Math.ceil((start + end.minutes * 60_000 - now) / 60_000);
  return {
    reached: remaining <= 0,
    progress: remaining > 0 ? `noch ${remaining} von ${end.minutes} Minuten` : 'Zeit abgelaufen',
  };
}

/**
 * Bestätigter Zustand als Stellplatzliste: je Standort die Folge ab der Zufahrt, dicht
 * zusammengeschoben. Nach dem Rangieren stehen Fahrzeuge nicht mehr auf festen Stellplätzen
 * (slotId leer); maßgeblich ist die Reihenfolge.
 */
export function placementsFromState(model: ShuntingModel, state: ShuntingState): Placement[] {
  const placements: Placement[] = [];
  for (const locationId of [
    ...model.network.locations.keys(),
    ...model.network.shuntingPositions.keys(),
  ]) {
    let offset = 0;
    for (const vehicleId of locationSequence(model, state, locationId)) {
      placements.push({ vehicleId, locationId, slotId: '', offsetMm: offset });
      offset += model.vehicles.get(vehicleId)?.lengthMm ?? 0;
    }
  }
  return placements;
}

/** Folgen je Standort ab der Zufahrt → Stellplatzliste. */
export function placementsFromSequences(
  model: ShuntingModel,
  sequences: ReadonlyMap<string, readonly string[]>,
): Placement[] {
  const placements: Placement[] = [];
  for (const [locationId, sequence] of sequences) {
    let offset = 0;
    for (const vehicleId of sequence) {
      placements.push({ vehicleId, locationId, slotId: '', offsetMm: offset });
      offset += model.vehicles.get(vehicleId)?.lengthMm ?? 0;
    }
  }
  return placements;
}

/** Folgen je Standort ab der Zufahrt aus einer Stellplatzliste. */
export function sequencesFromPlacements(
  content: LayoutContent,
  placements: readonly Placement[],
): Map<string, string[]> {
  const sequences = new Map<string, string[]>(content.locations.map((l) => [l.id, []]));
  for (const placement of [...placements].sort((a, b) => a.offsetMm - b.offsetMm)) {
    sequences.get(placement.locationId)?.push(placement.vehicleId);
  }
  return sequences;
}

/**
 * Prüft einen erfassten Zustand: jedes Fahrzeug des Betriebstags genau einmal, nur bekannte
 * Standorte, keine Überbelegung (gleiche Kapazität wie im Rangiermodell).
 */
export function checkCapturedState(
  content: LayoutContent,
  model: ShuntingModel,
  placements: readonly Placement[],
  name: (vehicleId: string) => string,
  /** Rangierpositionen erlaubt (nur beim Zwischenstand eines offenen Auftrags). */
  allowShunting = false,
): string[] {
  const problems: string[] = [];
  const counts = new Map<string, number>();
  for (const placement of placements) {
    counts.set(placement.vehicleId, (counts.get(placement.vehicleId) ?? 0) + 1);
    if (shuntingPositionOf(model, placement.locationId)) {
      if (!allowShunting) {
        problems.push(
          `${name(placement.vehicleId)} steht auf einer Rangierposition. Rangierpositionen gibt es nur im Zwischenstand; sonst stehen alle Fahrzeuge in Standorten.`,
        );
      }
    } else if (!model.network.locations.has(placement.locationId)) {
      const closed = content.locations.find(
        (location) => location.id === placement.locationId && location.closed,
      );
      problems.push(
        closed
          ? `${name(placement.vehicleId)} steht auf „${closed.name}“, das für diesen Betriebstag abgewählt ist.`
          : `${name(placement.vehicleId)} steht an einem unbekannten Standort.`,
      );
    }
  }
  for (const [vehicleId] of model.vehicles) {
    const count = counts.get(vehicleId) ?? 0;
    if (count === 0) problems.push(`${name(vehicleId)} fehlt.`);
    if (count > 1) problems.push(`${name(vehicleId)} steht mehrfach.`);
  }
  for (const vehicleId of counts.keys()) {
    if (!model.vehicles.has(vehicleId)) problems.push(`Unbekanntes Fahrzeug ${vehicleId}.`);
  }
  for (const locationId of new Set(placements.map((placement) => placement.locationId))) {
    const info = positionOf(model, locationId);
    const segment = info
      ? model.network.segments[model.network.segmentIndex.get(info.segmentId) ?? -1]
      : undefined;
    if (!segment) continue;
    const location = {
      name:
        content.locations.find((entry) => entry.id === locationId)?.name ??
        (shuntingPositionOf(model, locationId) ? 'Rangierposition' : locationId),
    };
    const used = placements
      .filter((placement) => placement.locationId === locationId)
      .reduce(
        (sum, placement) => sum + (model.vehicles.get(placement.vehicleId)?.lengthMm ?? 0),
        0,
      );
    if (used > segment.capacityMm) {
      problems.push(`„${location.name}“ ist überbelegt (${used} mm von ${segment.capacityMm} mm).`);
    }
  }
  return problems;
}

/** Endzustand einer Musterlösung (null, wenn sie im Startzustand nicht ausführbar ist). */
export function solutionEndState(
  model: ShuntingModel,
  start: ShuntingState,
  moves: readonly Move[],
): ShuntingState | null {
  let state: ShuntingState | null = start;
  for (const move of moves) {
    if (!state) return null;
    state = applyMove(model, state, move);
  }
  return state;
}

function locationName(content: LayoutContent, id: string): string {
  return `„${content.locations.find((location) => location.id === id)?.name ?? id}“`;
}

function conditionText(
  content: LayoutContent,
  condition: GoalCondition,
  name: (id: string) => string,
): string {
  if (condition.kind === 'vehicleIn') {
    return `${name(condition.vehicleId)} muss in ${condition.locationIds.map((id) => locationName(content, id)).join(' oder ')} stehen.`;
  }
  const where = locationName(content, condition.locationId);
  const wagons = condition.wagonIds.map(name).join(', ');
  switch (condition.kind) {
    case 'front':
      return `${where}: ab der Zufahrt zuerst ${wagons}.`;
    case 'back':
      return `${where}: zufahrtfern zuletzt ${wagons}.`;
    case 'exact':
      return condition.wagonIds.length === 0
        ? `${where} muss frei von Wagen sein.`
        : `${where}: genau ${wagons} in dieser Reihenfolge.`;
    case 'contains':
      return `${where} muss ${wagons} enthalten.`;
    case 'frontSet':
      return `${where}: ab der Zufahrt zuerst ${wagons}, Reihenfolge beliebig.`;
    case 'reordered':
      return `${where}: genau ${wagons}, in einer anderen Reihenfolge als zu Beginn.`;
  }
}

/** Nicht erfüllte Zielbedingungen in Worten (leer = Ziel erreicht). */
export function unmetGoal(
  content: LayoutContent,
  model: ShuntingModel,
  state: ShuntingState,
  goal: Goal,
  name: (id: string) => string,
): string[] {
  if (goalSatisfied(model, state, goal)) return [];
  const unmet = goal.conditions
    .filter((condition) => conditionMismatch(model, state, condition) > 0)
    .map((condition) => conditionText(content, condition, name));
  return unmet.length > 0 ? unmet : ['Alle Fahrzeuge müssen in Standorten stehen.'];
}
