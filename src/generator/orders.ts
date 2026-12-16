// Auftragsgenerator (docs/Auftragsgenerator.md „Pipeline“). Rein und deterministisch je Seed und
// Knotenbudget; unabhängig von der Oberfläche (läuft im Web Worker und in Tests).
//
// 1. Zustand aus dem bestätigten Snapshot, Abschnittsnetz der freigegebenen Anlage.
// 2. Kandidaten aller Familien aus aktuellen Wagen und Standorten, per Seed gemischt.
// 3. Bereits erfüllte Ziele verwerfen.
// 4. Je Lok mit den Regeln ihrer Eigenschaft lösen; nur SOLVED mit bestandenem Replay zählt
//    (UNKNOWN nie anbieten).
// 5. Schwierigkeit aus der Fahrtenzahl, Filter, Dubletten vermeiden.
// 6. Bis zu N Angebote; bei weniger transparent weniger.
import { createRng, shuffle, type Rng } from '../domain/random';
import type { Placement, SessionLocomotive, SessionVehicle } from '../domain/session/session';
import type { TrackSystem } from '../domain/track/catalog';
import type { LayoutContent } from '../domain/track/layout';
import { buildNetwork } from '../domain/shunting/network';
import { goalSatisfied, goalSignature, type Goal } from '../domain/shunting/goal';
import {
  difficultyOf,
  type Difficulty,
  type OrderDerivation,
  type OrderOffer,
  type OrderParams,
  type OrderSolution,
} from '../domain/shunting/order';
import {
  createModel,
  stateFromPlacements,
  wagonSequence,
  type ShuntingModel,
  type ShuntingState,
} from '../domain/shunting/state';
import {
  locoRules,
  locoUsage,
  usageLimits,
  traitEnvironment,
  traitRuleVersion,
  type CandidateFacts,
  type TraitEnvironment,
} from '../domain/traits/traitRules';
import { replay } from '../solver/replay';
import type { MoveRule } from '../domain/shunting/rules';
import { solve, solverVersion, type SolveBudget, type SolveResult } from '../solver/solver';
import { orderText, type TextNames } from './orderText';
import { locationCardCounts } from '../domain/setup/positions';
import type { EventOrderRules } from '../domain/session/events';
import { combineRules } from '../domain/shunting/rules';

export const generatorVersion = 'orders-2';

export interface OrderContextInput {
  content: LayoutContent;
  system: TrackSystem;
  vehicles: readonly SessionVehicle[];
  locomotives: readonly SessionLocomotive[];
  placements: readonly Placement[];
  stateRevision: number;
  /** Lok je abgeschlossenem Auftrag in zeitlicher Reihenfolge (für Einsatzgrenzen). */
  completedLocoIds?: readonly string[];
  /** Budget je Kandidat (auf die Loks aufgeteilt). */
  budget?: SolveBudget;
  /** Vorgaben aktiver Ereignisse (ausgesetzte Loks, Einzelfahrten, ruhende Eigenschaften). */
  eventRules?: EventOrderRules;
  now?: () => number;
}

export interface OrderInput extends OrderContextInput {
  seed: number;
  count: number;
  /** Erlaubte Schwierigkeiten; leer = alle. */
  difficulties: readonly Difficulty[];
  /** Gesamtbudget in ms. */
  totalTimeMs?: number;
  /** Signaturen von Zielen, die nicht erneut angeboten werden sollen. */
  excludeSignatures?: readonly string[];
  /** Nur Angebote, die mit dieser Lok lösbar sind (Gelungene Planung, Improvisation). */
  requireLocoId?: string;
  onProgress?: (progress: OrderProgress) => void;
}

export interface OrderProgress {
  examined: number;
  candidates: number;
  found: number;
}

export interface OrderStats {
  candidates: number;
  examined: number;
  solved: number;
  unsolvable: number;
  unknown: number;
  filtered: number;
}

export type OrderResult =
  | { status: 'ok'; offers: OrderOffer[]; stats: OrderStats; timedOut: boolean }
  | { status: 'invalid'; message: string };

/**
 * Budget je Kandidat, auf die Loks aufgeteilt (Messung 16.12.2026, docs/Phase3-Rangiermodell.md):
 * je Lok 30 000 Knoten in höchstens 1 s; die Breitensuche behält mit 15 % etwa so viele Knoten
 * wie bisher (4 500), damit Kürzeste-Aussagen auf kleinen Anlagen erhalten bleiben.
 */
export const defaultCandidateBudget: SolveBudget = {
  maxNodes: 90_000,
  timeMs: 3000,
  breadthShare: 0.15,
};

export interface Candidate {
  params: OrderParams;
  goal: Goal;
  wagonIds: string[];
  sourceLocationIds: string[];
  targetLocationIds: string[];
}

export interface GenerationContext {
  input: OrderContextInput;
  model: ShuntingModel;
  state: ShuntingState;
  env: TraitEnvironment;
  locationIds: string[];
  /** Standorte, auf denen Wagen stehen dürfen (Ziele für Wagen; ohne Gleise nur für Loks). */
  wagonLocationIds: string[];
  /** Standortkarten je Standort (= Stellplätze) für das Ziehen von Standortkarten. */
  locationCards: Map<string, number>;
  locoIds: string[];
  /** Loks, die wegen Ereignissen aussetzen, mit Grund (erscheinen als ungeeignet). */
  eventExcluded: { locoId: string; reason: string }[];
  traitOf: Map<string, string>;
  sequences: Map<string, string[]>;
  located: Map<string, string>;
  vehicles: Map<string, SessionVehicle>;
  names: TextNames;
  perLoco: SolveBudget;
  /** Zweiter Lauf für Loks mit Fahrtbeschränkung, wenn der erste ohne Ergebnis endet. */
  restrictedRetry: SolveBudget;
  now: () => number;
}

export function createContext(
  input: OrderContextInput,
): { status: 'ok'; context: GenerationContext } | { status: 'invalid'; message: string } {
  if (input.content.pieces.some((piece) => piece.derivedPorts)) {
    return { status: 'invalid', message: 'Die Anlage enthält nicht verifizierte Gleisgeometrie.' };
  }
  const network = buildNetwork(input.content, input.system);
  const model = createModel(network, input.vehicles);
  let state: ShuntingState;
  try {
    state = stateFromPlacements(model, input.placements);
  } catch (error) {
    return { status: 'invalid', message: error instanceof Error ? error.message : String(error) };
  }
  const locationIds = input.content.locations
    .map((location) => location.id)
    .filter((id) => network.locations.has(id));
  const allLocoIds = input.locomotives
    .map((entry) => entry.vehicleId)
    .filter((id) => model.vehicles.has(id));
  if (allLocoIds.length === 0) return { status: 'invalid', message: 'Keine Lok im Betriebstag.' };
  const eventExcluded = (input.eventRules?.excludedLocos ?? []).filter((entry) =>
    allLocoIds.includes(entry.locoId),
  );
  const locoIds = allLocoIds.filter((id) => !eventExcluded.some((entry) => entry.locoId === id));
  if (locoIds.length === 0) {
    return {
      status: 'invalid',
      message:
        'Wegen der geltenden Ereignisse darf derzeit keine Lok fahren. Ein Ereignis beenden.',
    };
  }
  // Frisch gewartet: Die Eigenschaften dieser Loks ruhen.
  const suspended = new Set(input.eventRules?.suspendedTraitLocoIds ?? []);

  const sequences = new Map(locationIds.map((id) => [id, wagonSequence(model, state, id)]));
  const located = new Map<string, string>();
  for (const [locationId, wagons] of sequences) {
    for (const wagon of wagons) located.set(wagon, locationId);
  }
  const vehicles = new Map(input.vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const locationName = new Map(
    input.content.locations.map((location) => [location.id, location.name]),
  );
  const budget = input.budget ?? defaultCandidateBudget;
  return {
    status: 'ok',
    context: {
      input,
      model,
      state,
      env: traitEnvironment(network, input.content.locations),
      locationIds,
      wagonLocationIds: locationIds.filter((id) => {
        const info = network.locations.get(id);
        return info
          ? network.segments[network.segmentIndex.get(info.segmentId) ?? -1]?.wagonsAllowed
          : false;
      }),
      locationCards: locationCardCounts(input.content, input.system, input.vehicles),
      locoIds,
      eventExcluded,
      traitOf: new Map(
        input.locomotives.map((entry) => [
          entry.vehicleId,
          suspended.has(entry.vehicleId) ? '' : entry.traitId,
        ]),
      ),
      sequences,
      located,
      vehicles,
      names: {
        location: (id) => locationName.get(id) ?? id,
        wagon: (id) => {
          const vehicle = vehicles.get(id);
          return vehicle ? vehicle.name : id;
        },
      },
      perLoco: {
        ...budget,
        maxNodes: Math.max(1, Math.floor(budget.maxNodes / locoIds.length)),
        timeMs: budget.timeMs / locoIds.length,
      },
      restrictedRetry: {
        ...budget,
        maxNodes: Math.max(1, Math.floor(budget.maxNodes / locoIds.length)) * 3,
        timeMs: (budget.timeMs / locoIds.length) * 3,
      },
      now: input.now ?? (() => performance.now()),
    },
  };
}

/** Ziel und Kennzahlen eines Auftrags aus seinen Parametern. */
export function candidateFromParams(
  context: Pick<GenerationContext, 'located'>,
  params: OrderParams,
): Candidate {
  const origins = (wagons: readonly string[]) => [
    ...new Set(wagons.map((wagon) => context.located.get(wagon) ?? '').filter(Boolean)),
  ];
  switch (params.family) {
    case 'single':
      return {
        params,
        goal: {
          conditions: [{ kind: params.side, locationId: params.target, wagonIds: [params.wagon] }],
        },
        wagonIds: [params.wagon],
        sourceLocationIds: [params.source],
        targetLocationIds: [params.target],
      };
    case 'group':
      return {
        params,
        goal: {
          conditions: [
            { kind: params.targetSide, locationId: params.target, wagonIds: params.wagons },
          ],
        },
        wagonIds: params.wagons,
        sourceLocationIds: [params.source],
        targetLocationIds: [params.target],
      };
    case 'swap':
      return {
        params,
        goal: {
          conditions: [
            { kind: params.side, locationId: params.first, wagonIds: [params.secondWagon] },
            { kind: params.side, locationId: params.second, wagonIds: [params.firstWagon] },
          ],
        },
        wagonIds: [params.firstWagon, params.secondWagon],
        sourceLocationIds: [params.first, params.second],
        targetLocationIds: [params.second, params.first],
      };
    case 'reverse':
      return {
        params,
        goal: {
          conditions: [
            params.anyOrder
              ? {
                  kind: 'reordered',
                  locationId: params.location,
                  wagonIds: params.wagons,
                  notOrder: params.wagons,
                }
              : {
                  kind: 'exact',
                  locationId: params.location,
                  wagonIds: params.targetOrder ?? [...params.wagons].reverse(),
                },
          ],
        },
        wagonIds: params.wagons,
        sourceLocationIds: [params.location],
        targetLocationIds: [params.location],
      };
    case 'clear':
      return {
        params,
        goal: { conditions: [{ kind: 'exact', locationId: params.location, wagonIds: [] }] },
        wagonIds: params.wagons,
        sourceLocationIds: [params.location],
        targetLocationIds: [],
      };
    case 'collect': {
      const wagons = params.items.map((item) => item.wagon);
      return {
        params,
        goal: { conditions: [{ kind: 'contains', locationId: params.target, wagonIds: wagons }] },
        wagonIds: wagons,
        sourceLocationIds: params.items.map((item) => item.source),
        targetLocationIds: [params.target],
      };
    }
    case 'train':
      return {
        params,
        goal: {
          conditions: [
            {
              kind: params.anyOrder ? 'frontSet' : 'front',
              locationId: params.target,
              wagonIds: params.wagons,
            },
          ],
        },
        wagonIds: params.wagons,
        sourceLocationIds: origins(params.wagons),
        targetLocationIds: [params.target],
      };
    case 'type':
      return {
        params,
        goal: {
          conditions: [{ kind: 'contains', locationId: params.target, wagonIds: params.wagons }],
        },
        wagonIds: params.wagons,
        sourceLocationIds: origins(params.wagons),
        targetLocationIds: [params.target],
      };
  }
}

export function enumerateParams(context: GenerationContext, rng: Rng): OrderParams[] {
  const { sequences: seq, locationIds, located, vehicles } = context;
  // Ziele für Wagen: nur Standorte, auf denen Wagen stehen dürfen.
  const targets = context.wagonLocationIds;
  const result: OrderParams[] = [];
  for (const [source, wagons] of seq) {
    const count = wagons.length;
    wagons.forEach((wagon, index) => {
      for (const target of targets) {
        if (target === source) continue;
        for (const side of ['front', 'back'] as const) {
          result.push({ family: 'single', source, index, count, wagon, target, side });
        }
      }
    });
    for (const size of [2, 3]) {
      if (count < size) continue;
      for (const side of ['front', 'back'] as const) {
        const group = side === 'front' ? wagons.slice(0, size) : wagons.slice(count - size);
        for (const target of targets) {
          if (target === source) continue;
          for (const targetSide of ['front', 'back'] as const) {
            result.push({ family: 'group', source, side, wagons: group, target, targetSide });
          }
        }
      }
    }
    if (count >= 2 && count <= 3 && targets.includes(source))
      result.push({ family: 'reverse', location: source, wagons });
    if (count >= 1 && count <= 3) result.push({ family: 'clear', location: source, wagons });
  }
  for (const [i, first] of targets.entries()) {
    for (const second of targets.slice(i + 1)) {
      const a = seq.get(first) ?? [];
      const b = seq.get(second) ?? [];
      for (const side of ['front', 'back'] as const) {
        const firstWagon = side === 'front' ? a[0] : a.at(-1);
        const secondWagon = side === 'front' ? b[0] : b.at(-1);
        if (!firstWagon || !secondWagon) continue;
        result.push({ family: 'swap', first, second, side, firstWagon, secondWagon });
      }
    }
  }
  for (const target of targets) {
    const sources = locationIds.filter((id) => id !== target && (seq.get(id) ?? []).length > 0);
    for (const [i, s1] of sources.entries()) {
      for (const s2 of sources.slice(i + 1)) {
        const w1 = seq.get(s1)?.[0];
        const w2 = seq.get(s2)?.[0];
        if (!w1 || !w2) continue;
        result.push({
          family: 'collect',
          target,
          items: [
            { wagon: w1, source: s1 },
            { wagon: w2, source: s2 },
          ],
        });
      }
    }
  }
  const allWagons = [...located.keys()];
  if (allWagons.length >= 3) {
    for (const target of targets) {
      for (let attempt = 0; attempt < 3; attempt++) {
        result.push({ family: 'train', target, wagons: shuffle(rng, allWagons).slice(0, 3) });
      }
    }
  }
  const byType = new Map<string, string[]>();
  for (const wagon of allWagons) {
    const type = vehicles.get(wagon)?.vehicleType.trim() ?? '';
    if (type) byType.set(type, [...(byType.get(type) ?? []), wagon]);
  }
  for (const [vehicleType, wagons] of byType) {
    if (wagons.length < 2 || wagons.length > 3) continue;
    for (const target of targets) result.push({ family: 'type', target, vehicleType, wagons });
  }
  return result;
}

/** Abwechslung: je Familie mischen, dann reihum in zufälliger Familienreihenfolge ziehen. */
export function interleaveFamilies(rng: Rng, params: readonly OrderParams[]): OrderParams[] {
  const byFamily = new Map<string, OrderParams[]>();
  for (const entry of params) {
    byFamily.set(entry.family, [...(byFamily.get(entry.family) ?? []), entry]);
  }
  const queues = shuffle(rng, [...byFamily.keys()].sort()).map((family) =>
    shuffle(rng, byFamily.get(family) ?? []),
  );
  const result: OrderParams[] = [];
  for (let round = 0; result.length < params.length; round++) {
    for (const queue of queues) {
      const next = queue[round];
      if (next) result.push(next);
    }
  }
  return result;
}

export function candidateFacts(context: GenerationContext, candidate: Candidate): CandidateFacts {
  return {
    wagonIds: candidate.wagonIds,
    originIds: candidate.wagonIds.map((wagonId) => context.located.get(wagonId) ?? ''),
    positions: candidate.wagonIds.map((wagonId) => {
      const sequence = context.sequences.get(context.located.get(wagonId) ?? '') ?? [];
      return { wagonId, index: sequence.indexOf(wagonId), count: sequence.length };
    }),
  };
}

export type Evaluation =
  | { status: 'solved'; offer: OrderOffer }
  | { status: 'satisfied' }
  | { status: 'unsolvable' }
  | { status: 'unknown' };

/** Löst einen Kandidaten je Lok unter ihren Eigenschaften und prüft jede Lösung per Replay. */
export function evaluateCandidate(
  context: GenerationContext,
  candidate: Candidate,
  meta: { id: string; seed: number; derivedFrom?: OrderDerivation },
): Evaluation {
  const { model, state, input } = context;
  if (goalSatisfied(model, state, candidate.goal)) return { status: 'satisfied' };
  const facts = candidateFacts(context, candidate);
  const completed = input.completedLocoIds ?? [];
  const solutions: Record<string, OrderSolution> = {};
  const ineligible: { locoId: string; reason: string }[] = [...context.eventExcluded];
  let anyUnknown = false;
  const undecided: {
    locoId: string;
    goal: Goal;
    rules: { moveRule: MoveRule };
    retried: boolean;
  }[] = [];
  const limits = usageLimits(
    context.locoIds.map((vehicleId) => ({
      vehicleId,
      traitId: context.traitOf.get(vehicleId) ?? '',
    })),
    completed,
  );
  // Bleibt eine Lok ohne Fahrtbeschränkung unentschieden, solange noch keine Lösung vorliegt, gilt
  // das meist auch für die übrigen: Sie werden dann nicht mehr gerechnet (spart Zeit für weitere
  // Kandidaten; der Kandidat bleibt unentschieden und wird nicht angeboten).
  let skipRest = false;
  for (const locoId of context.locoIds) {
    let rules = locoRules(
      context.traitOf.get(locoId) ?? null,
      locoId,
      context.env,
      facts,
      locoUsage(completed, locoId),
      limits.get(locoId)?.lifted ?? false,
    );
    if (rules.blocked) {
      ineligible.push({ locoId, reason: rules.blocked });
      continue;
    }
    if (input.eventRules?.singleWagons) {
      // Einzelgänger: In jeder Fahrt höchstens ein Wagen.
      rules = {
        ...rules,
        moveRule: combineRules([rules.moveRule, singleWagonRule]),
        restricted: true,
      };
    }
    const goal: Goal = rules.extraGoal
      ? { conditions: [...candidate.goal.conditions, rules.extraGoal] }
      : candidate.goal;
    if (skipRest) {
      undecided.push({ locoId, goal, rules, retried: true });
      continue;
    }
    let result = solve(model, state, goal, [locoId], context.perLoco, context.now, rules.moveRule);
    // Fahrtbeschränkte Loks brauchen oft mehr Fahrten: zweiter Lauf mit größerem Budget, damit
    // sie nicht vorschnell als ungeeignet gelten (docs/Lokeigenschaften.md, Schwacher Motor).
    if (result.status === 'UNKNOWN' && rules.restricted) {
      result = solve(
        model,
        state,
        goal,
        [locoId],
        context.restrictedRetry,
        context.now,
        rules.moveRule,
      );
    }
    if (result.status === 'UNKNOWN') {
      // Später erneut, falls der Auftrag mit einer anderen Lok lösbar ist (siehe unten).
      undecided.push({ locoId, goal, rules, retried: rules.restricted });
      if (!rules.restricted && Object.keys(solutions).length === 0) skipRest = true;
      continue;
    }
    finish(locoId, goal, rules, result);
  }
  // Ist der Auftrag mit einer Lok lösbar, wird er angeboten. Unentschiedene Loks bekommen dann
  // ein größeres Budget, damit sie nicht vorschnell als ungeeignet gelten.
  for (const entry of undecided) {
    const result =
      Object.keys(solutions).length > 0 && !entry.retried
        ? solve(
            model,
            state,
            entry.goal,
            [entry.locoId],
            context.restrictedRetry,
            context.now,
            entry.rules.moveRule,
          )
        : null;
    if (!result || result.status === 'UNKNOWN') {
      anyUnknown = true;
      ineligible.push({
        locoId: entry.locoId,
        reason: 'Mit dieser Lok wurde keine Lösung gefunden.',
      });
      continue;
    }
    finish(entry.locoId, entry.goal, entry.rules, result);
  }

  function finish(locoId: string, goal: Goal, rules: { moveRule: MoveRule }, result: SolveResult) {
    if (result.status !== 'SOLVED' || result.moves.length === 0) {
      ineligible.push({
        locoId,
        reason:
          result.status === 'SOLVED'
            ? 'Ziel ist mit dieser Lok bereits erfüllt.'
            : 'Mit dieser Lok und ihrer Eigenschaft im Modell nicht lösbar.',
      });
      return;
    }
    const checked = replay(
      input.content,
      input.system,
      model,
      state,
      result.moves,
      goal,
      rules.moveRule,
    );
    if (!checked.ok) {
      ineligible.push({ locoId, reason: 'Lösung hat die unabhängige Prüfung nicht bestanden.' });
      return;
    }
    solutions[locoId] = { locoId, moves: result.moves, optimal: result.optimal, goal };
  }
  let best: OrderSolution | null = null;
  for (const entry of Object.values(solutions)) {
    if (!best || entry.moves.length < best.moves.length) best = entry;
  }
  if (!best) return anyUnknown ? { status: 'unknown' } : { status: 'unsolvable' };
  return {
    status: 'solved',
    offer: {
      id: meta.id,
      family: candidate.params.family,
      params: candidate.params,
      text: orderText(candidate.params, context.names),
      goal: candidate.goal,
      wagonIds: candidate.wagonIds,
      sourceLocationIds: candidate.sourceLocationIds,
      targetLocationIds: candidate.targetLocationIds,
      eligibleLocoIds: context.locoIds.filter((id) => solutions[id]),
      solutions,
      solution: best,
      ineligible,
      ...(meta.derivedFrom ? { derivedFrom: meta.derivedFrom } : {}),
      difficulty: difficultyOf(best.moves.length),
      sourceRevision: input.stateRevision,
      seed: meta.seed,
      generatorVersion,
      solverVersion,
      traitRuleVersion,
    },
  };
}

/** Ereignis „Einzelgänger“: Wagen nur einzeln bewegen. */
const singleWagonRule: MoveRule = {
  initial: '',
  next: (tag, context) => (context.wagons.length <= 1 ? tag : null),
};

export function generateOrders(input: OrderInput): OrderResult {
  const created = createContext(input);
  if (created.status === 'invalid') return created;
  const { context } = created;
  const { now } = context;
  const started = now();
  const totalTimeMs = input.totalTimeMs ?? 30_000;
  const rng = createRng(input.seed);
  const candidates = interleaveFamilies(rng, enumerateParams(context, rng)).map((params) =>
    candidateFromParams(context, params),
  );

  const stats: OrderStats = {
    candidates: candidates.length,
    examined: 0,
    solved: 0,
    unsolvable: 0,
    unknown: 0,
    filtered: 0,
  };
  const offers: OrderOffer[] = [];
  const seen = new Set<string>(input.excludeSignatures ?? []);
  let timedOut = false;

  for (const candidate of candidates) {
    if (offers.length >= input.count) break;
    if (now() - started > totalTimeMs) {
      timedOut = true;
      break;
    }
    const signature = goalSignature(candidate.goal);
    if (seen.has(signature)) continue;
    seen.add(signature);
    if (input.requireLocoId) {
      const traitId = context.traitOf.get(input.requireLocoId) ?? null;
      const rules = locoRules(
        traitId,
        input.requireLocoId,
        context.env,
        candidateFacts(context, candidate),
        locoUsage(input.completedLocoIds ?? [], input.requireLocoId),
      );
      if (rules.blocked) continue;
    }
    const evaluation = evaluateCandidate(context, candidate, {
      id: `${input.stateRevision}-${input.seed}-${offers.length + 1}`,
      seed: input.seed,
    });
    if (evaluation.status === 'satisfied') continue;
    stats.examined += 1;
    input.onProgress?.({
      examined: stats.examined,
      candidates: candidates.length,
      found: offers.length,
    });
    if (evaluation.status === 'unknown') {
      stats.unknown += 1;
      continue;
    }
    if (evaluation.status === 'unsolvable') {
      stats.unsolvable += 1;
      continue;
    }
    stats.solved += 1;
    if (input.requireLocoId && !evaluation.offer.eligibleLocoIds.includes(input.requireLocoId)) {
      stats.filtered += 1;
      continue;
    }
    if (
      input.difficulties.length > 0 &&
      !input.difficulties.includes(evaluation.offer.difficulty)
    ) {
      stats.filtered += 1;
      continue;
    }
    offers.push(evaluation.offer);
  }
  return { status: 'ok', offers, stats, timedOut };
}
