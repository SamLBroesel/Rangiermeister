// Szenariobeschreibung prüfen und in Szenarioschritte übersetzen (docs/Szenarien.md). Rein und
// unabhängig von der Oberfläche (Web Worker, Tests). Jeder Schritt wird aus dem Endzustand der
// Musterlösung des vorigen Schritts gelöst und per Replay geprüft; scheitert ein Schritt, ist das
// ganze Szenario ungültig (UNKNOWN zählt als nicht lösbar, docs/Auftragsgenerator.md).
import {
  placementsFromSequences,
  placementsFromState,
  solutionEndState,
} from '../domain/session/gameState';
import {
  estimatedMinutes,
  resolveStepParams,
  scenarioDifficulty,
  type ScenarioDefinition,
} from '../domain/session/scenarioDefinition';
import type {
  Placement,
  ScenarioStep,
  SessionLocomotive,
  SessionVehicle,
} from '../domain/session/session';
import type { GoalCondition } from '../domain/shunting/goal';
import { buildNetwork } from '../domain/shunting/network';
import type { Difficulty } from '../domain/shunting/order';
import { createModel } from '../domain/shunting/state';
import type { TrackSystem } from '../domain/track/catalog';
import type { LayoutContent } from '../domain/track/layout';
import type { SolveBudget } from '../solver/solver';
import { candidateFromParams, createContext, evaluateCandidate } from './orders';

export interface CompileInput {
  definition: ScenarioDefinition;
  content: LayoutContent;
  system: TrackSystem;
  /** Einsatzbereite, vermessene Fahrzeuge, aus denen das Szenario wählt. */
  fleet: readonly SessionVehicle[];
  /** Budget je Schritt (auf die Loks aufgeteilt). */
  budget?: SolveBudget;
  now?: () => number;
}

export interface CompiledScenario {
  vehicles: SessionVehicle[];
  locomotives: SessionLocomotive[];
  start: Placement[];
  steps: ScenarioStep[];
  movesPerStep: number[];
  difficulty: Difficulty;
  durationMin: number;
}

export type CompileResult =
  | { ok: true; scenario: CompiledScenario }
  | {
      ok: false;
      problems: string[];
      /** 0-basierter Schritt, an dem die Prüfung scheiterte (fehlt = Startlage). */
      stepIndex?: number;
      /** Zustand vor dem gescheiterten Schritt in Worten (für eine Korrektur). */
      state?: string;
    };

/**
 * Großzügiger als im Generator: Ein Szenario wird nur einmal geprüft. Es begrenzt vor allem die
 * Knotenzahl (gleiches Ergebnis auf schnellen und langsamen Geräten); die Zeit ist nur Notbremse.
 */
export const scenarioStepBudget: SolveBudget = {
  maxNodes: 180_000,
  timeMs: 30_000,
  breadthShare: 0.15,
};

export function compileScenario(input: CompileInput): CompileResult {
  const { definition, content, system } = input;
  const fleet = new Map(input.fleet.map((vehicle) => [vehicle.id, vehicle]));
  const locations = new Map(
    content.locations.filter((location) => !location.closed).map((l) => [l.id, l]),
  );
  const name = (id: string) => fleet.get(id)?.name ?? locations.get(id)?.name ?? id;
  const problems: string[] = [];

  const seen = new Set<string>();
  for (const entry of definition.start) {
    if (!locations.has(entry.locationId))
      problems.push(`Unbekannter Standort ${entry.locationId}.`);
    for (const vehicleId of entry.vehicleIds) {
      if (!fleet.has(vehicleId))
        problems.push(`Unbekanntes oder nicht einsatzbereites Fahrzeug ${vehicleId}.`);
      if (seen.has(vehicleId)) problems.push(`${name(vehicleId)} steht mehrfach in der Startlage.`);
      seen.add(vehicleId);
    }
  }
  for (const locoId of definition.locomotives) {
    const loco = fleet.get(locoId);
    if (!loco || loco.kind !== 'locomotive')
      problems.push(`${name(locoId)} ist keine verfügbare Lok.`);
    else if (!seen.has(locoId)) problems.push(`Die Lok ${loco.name} fehlt in der Startlage.`);
  }
  for (const vehicleId of seen) {
    const vehicle = fleet.get(vehicleId);
    if (vehicle?.kind === 'locomotive' && !definition.locomotives.includes(vehicleId)) {
      problems.push(
        `${vehicle.name} steht in der Startlage, ist aber nicht als Lok des Szenarios genannt.`,
      );
    }
  }
  if (problems.length > 0) return { ok: false, problems };

  const vehicles = [...seen]
    .map((vehicleId) => fleet.get(vehicleId))
    .filter((v) => v !== undefined);
  const locomotives: SessionLocomotive[] = definition.locomotives.map((vehicleId) => ({
    vehicleId,
    traitId: '',
  }));
  const network = buildNetwork(content, system);
  const model = createModel(network, vehicles);
  for (const entry of definition.start) {
    const info = network.locations.get(entry.locationId);
    const segment = info
      ? network.segments[network.segmentIndex.get(info.segmentId) ?? -1]
      : undefined;
    const wagons = entry.vehicleIds.filter((id) => fleet.get(id)?.kind === 'wagon');
    if (segment && !segment.wagonsAllowed && wagons.length > 0) {
      problems.push(`In ${name(entry.locationId)} dürfen keine Wagen stehen.`);
    }
    const used = entry.vehicleIds.reduce((sum, id) => sum + (fleet.get(id)?.lengthMm ?? 0), 0);
    if (segment && used > segment.capacityMm) {
      problems.push(
        `${name(entry.locationId)} ist überbelegt (${used} mm von ${segment.capacityMm} mm).`,
      );
    }
  }
  if (problems.length > 0) return { ok: false, problems };
  const start = placementsFromSequences(
    model,
    new Map(definition.start.map((entry) => [entry.locationId, entry.vehicleIds])),
  );

  const steps: ScenarioStep[] = [];
  const movesPerStep: number[] = [];
  let placements = start;
  // Zugestellte Wagen (Wagen → Standort) bleiben in späteren Schritten stehen, außer ein Schritt
  // bewegt sie ausdrücklich: Sonst würde die Musterlösung die Geschichte zwischendurch auflösen.
  const held = new Map<string, string>();
  for (const [index, step] of definition.steps.entries()) {
    const created = createContext({
      content,
      system,
      vehicles,
      locomotives,
      placements,
      stateRevision: index,
      budget: input.budget ?? scenarioStepBudget,
      ...(input.now ? { now: input.now } : {}),
    });
    if (created.status !== 'ok') {
      return { ok: false, problems: [created.message], ...(index > 0 ? { stepIndex: index } : {}) };
    }
    const { context } = created;
    const stateText = describeSequences(context.sequences, name);
    const resolved = resolveStepParams(step.goal, {
      sequences: context.sequences,
      wagonLocationIds: context.wagonLocationIds,
      vehicleType: (id) => fleet.get(id)?.vehicleType,
      name,
    });
    if (!resolved.ok) {
      return { ok: false, problems: [resolved.reason], stepIndex: index, state: stateText };
    }
    const base = candidateFromParams(context, resolved.params);
    const keep = heldConditions(held, base.wagonIds);
    const candidate = { ...base, goal: { conditions: [...base.goal.conditions, ...keep] } };
    const evaluation = evaluateCandidate(context, candidate, {
      id: `scenario-step-${index + 1}`,
      seed: index + 1,
    });
    if (evaluation.status !== 'solved') {
      const reason = {
        satisfied: 'Das Ziel ist vor diesem Schritt bereits erfüllt.',
        unsolvable: 'Das Ziel ist mit keiner Lok des Szenarios erreichbar.',
        unknown: 'Für das Ziel wurde im Rechenbudget keine geprüfte Lösung gefunden.',
      }[evaluation.status];
      return { ok: false, problems: [reason], stepIndex: index, state: stateText };
    }
    const { offer } = evaluation;
    const end = solutionEndState(model, context.state, offer.solution.moves);
    if (!end) {
      return {
        ok: false,
        problems: ['Die Musterlösung ließ sich nicht nachspielen.'],
        stepIndex: index,
        state: stateText,
      };
    }
    const text = [offer.text, keepText(keep, name)].filter(Boolean).join(' ');
    steps.push({ text, story: step.story, offer: { ...offer, text } });
    movesPerStep.push(offer.solution.moves.length);
    placements = placementsFromState(model, end);
    for (const wagon of base.wagonIds) held.delete(wagon);
    for (const condition of base.goal.conditions) {
      if (condition.kind === 'vehicleIn') continue;
      for (const wagon of condition.wagonIds) held.set(wagon, condition.locationId);
    }
  }
  return {
    ok: true,
    scenario: {
      vehicles,
      locomotives,
      start,
      steps,
      movesPerStep,
      difficulty: scenarioDifficulty(movesPerStep),
      durationMin: estimatedMinutes(movesPerStep),
    },
  };
}

/** Bedingungen „bleibt stehen“ je Standort für alle zugestellten Wagen, die der Schritt nicht bewegt. */
function heldConditions(
  held: ReadonlyMap<string, string>,
  moved: readonly string[],
): GoalCondition[] {
  const byLocation = new Map<string, string[]>();
  for (const [wagon, locationId] of held) {
    if (moved.includes(wagon)) continue;
    byLocation.set(locationId, [...(byLocation.get(locationId) ?? []), wagon]);
  }
  return [...byLocation].map(([locationId, wagonIds]) => ({
    kind: 'contains' as const,
    locationId,
    wagonIds,
  }));
}

function keepText(conditions: readonly GoalCondition[], name: (id: string) => string): string {
  const parts = conditions.flatMap((condition) =>
    condition.kind === 'contains'
      ? [`${condition.wagonIds.map(name).join(', ')} in „${name(condition.locationId)}“`]
      : [],
  );
  return parts.length === 0
    ? ''
    : `Bereits zugestellt und am Ende wieder an ihrem Platz: ${parts.join('; ')}.`;
}

/** Wagenfolgen in Worten, z. B. für eine Korrekturanfrage. */
export function describeSequences(
  sequences: ReadonlyMap<string, readonly string[]>,
  name: (id: string) => string,
): string {
  return [...sequences]
    .map(
      ([locationId, wagons]) =>
        `${name(locationId)} [${locationId}]: ${wagons.length === 0 ? 'leer' : wagons.map((id) => `${name(id)} [${id}]`).join(', ')}`,
    )
    .join('\n');
}

/**
 * Fahrten für einen einzelnen Wagen zwischen je zwei Wagenstandorten, mit der Lok im ersten
 * Lokstandort und sonst leerer Anlage (Hinweis für die Generierung, keine Zusage).
 */
export interface TravelMatrix {
  /** von → nach → Fahrten (null = keine geprüfte Lösung). */
  moves: Record<string, Record<string, number | null>>;
  capacityMm: Record<string, number>;
  wagonLocationIds: string[];
}

export function travelMatrix(
  content: LayoutContent,
  system: TrackSystem,
  fleet: readonly SessionVehicle[],
): TravelMatrix {
  const network = buildNetwork(content, system);
  const capacityMm: Record<string, number> = {};
  const wagonLocationIds: string[] = [];
  let locoLocation: string | null = null;
  for (const location of content.locations) {
    const info = network.locations.get(location.id);
    const segment = info
      ? network.segments[network.segmentIndex.get(info.segmentId) ?? -1]
      : undefined;
    if (!segment || location.closed) continue;
    capacityMm[location.id] = segment.capacityMm;
    if (segment.wagonsAllowed) wagonLocationIds.push(location.id);
    else locoLocation ??= location.id;
  }
  const moves: TravelMatrix['moves'] = {};
  const loco = fleet.find((vehicle) => vehicle.kind === 'locomotive');
  const wagon = [...fleet]
    .filter((vehicle) => vehicle.kind === 'wagon')
    .sort((a, b) => a.lengthMm - b.lengthMm)[0];
  if (!loco || !wagon) return { moves, capacityMm, wagonLocationIds };
  for (const from of wagonLocationIds) {
    const row: Record<string, number | null> = {};
    for (const to of wagonLocationIds) {
      if (from === to) continue;
      const home = locoLocation ?? wagonLocationIds.find((id) => id !== from && id !== to);
      if (!home) continue;
      const result = compileScenario({
        definition: {
          title: 'Fahrtentabelle',
          intro: '-',
          outro: '',
          locomotives: [loco.id],
          start: [
            { locationId: home, vehicleIds: [loco.id] },
            { locationId: from, vehicleIds: [wagon.id] },
          ],
          steps: [
            { story: '-', goal: { kind: 'single', wagon: wagon.id, target: to, side: 'front' } },
          ],
        },
        content,
        system,
        fleet: [loco, wagon],
        budget: { maxNodes: 30_000, timeMs: 500, breadthShare: 0.15 },
      });
      row[to] = result.ok ? (result.scenario.movesPerStep[0] ?? null) : null;
    }
    moves[from] = row;
  }
  return { moves, capacityMm, wagonLocationIds };
}
