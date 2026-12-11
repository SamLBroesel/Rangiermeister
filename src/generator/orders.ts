// Auftragsgenerator (docs/Auftragsgenerator.md „Pipeline“). Rein und deterministisch je Seed und
// Knotenbudget; unabhängig von der Oberfläche (läuft im Web Worker und in Tests).
//
// 1. Zustand aus dem bestätigten Snapshot, Abschnittsnetz der freigegebenen Anlage.
// 2. Kandidaten aller Familien aus aktuellen Wagen und Standorten, per Seed gemischt.
// 3. Bereits erfüllte Ziele verwerfen.
// 4. Je Lok lösen; nur SOLVED mit bestandenem Replay zählt (UNKNOWN nie anbieten).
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
import { replay } from '../solver/replay';
import { solve, solverVersion, type SolveBudget } from '../solver/solver';
import { orderText } from './orderText';

export const generatorVersion = 'orders-1';

export interface OrderInput {
  content: LayoutContent;
  system: TrackSystem;
  vehicles: readonly SessionVehicle[];
  locomotives: readonly SessionLocomotive[];
  placements: readonly Placement[];
  stateRevision: number;
  seed: number;
  count: number;
  /** Erlaubte Schwierigkeiten; leer = alle. */
  difficulties: readonly Difficulty[];
  /** Budget je Kandidat (auf die Loks aufgeteilt). */
  budget?: SolveBudget;
  /** Gesamtbudget in ms. */
  totalTimeMs?: number;
  now?: () => number;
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

export const defaultCandidateBudget: SolveBudget = {
  maxNodes: 40_000,
  timeMs: 3000,
  breadthShare: 0.3,
};

interface Candidate {
  params: OrderParams;
  goal: Goal;
  wagonIds: string[];
  sourceLocationIds: string[];
  targetLocationIds: string[];
}

function enumerateCandidates(
  model: ShuntingModel,
  state: ShuntingState,
  locationIds: readonly string[],
  vehicles: ReadonlyMap<string, SessionVehicle>,
  rng: Rng,
): Candidate[] {
  const seq = new Map(locationIds.map((id) => [id, wagonSequence(model, state, id)]));
  const candidates: Candidate[] = [];
  const located = new Map<string, string>();
  for (const [locationId, wagons] of seq)
    for (const wagon of wagons) located.set(wagon, locationId);

  for (const [source, wagons] of seq) {
    const count = wagons.length;
    // Einzeltransport.
    wagons.forEach((wagon, index) => {
      for (const target of locationIds) {
        if (target === source) continue;
        for (const side of ['front', 'back'] as const) {
          candidates.push({
            params: { family: 'single', source, index, count, wagon, target, side },
            goal: { conditions: [{ kind: side, locationId: target, wagonIds: [wagon] }] },
            wagonIds: [wagon],
            sourceLocationIds: [source],
            targetLocationIds: [target],
          });
        }
      }
    });
    // Gruppentransport (2–3 zusammenhängende Wagen vom vorderen oder hinteren Ende).
    for (const size of [2, 3]) {
      if (count < size) continue;
      for (const side of ['front', 'back'] as const) {
        const group = side === 'front' ? wagons.slice(0, size) : wagons.slice(count - size);
        for (const target of locationIds) {
          if (target === source) continue;
          for (const targetSide of ['front', 'back'] as const) {
            candidates.push({
              params: { family: 'group', source, side, wagons: group, target, targetSide },
              goal: { conditions: [{ kind: targetSide, locationId: target, wagonIds: group }] },
              wagonIds: group,
              sourceLocationIds: [source],
              targetLocationIds: [target],
            });
          }
        }
      }
    }
    // Reihenfolge umkehren (2–3 Wagen) und Freiräumen (1–3 Wagen).
    if (count >= 2 && count <= 3) {
      candidates.push({
        params: { family: 'reverse', location: source, wagons },
        goal: {
          conditions: [{ kind: 'exact', locationId: source, wagonIds: [...wagons].reverse() }],
        },
        wagonIds: wagons,
        sourceLocationIds: [source],
        targetLocationIds: [source],
      });
    }
    if (count >= 1 && count <= 3) {
      candidates.push({
        params: { family: 'clear', location: source, wagons },
        goal: { conditions: [{ kind: 'exact', locationId: source, wagonIds: [] }] },
        wagonIds: wagons,
        sourceLocationIds: [source],
        targetLocationIds: [],
      });
    }
  }

  // Tausch der vordersten bzw. hintersten Wagen zweier Standorte.
  for (const [i, first] of locationIds.entries()) {
    for (const second of locationIds.slice(i + 1)) {
      const a = seq.get(first) ?? [];
      const b = seq.get(second) ?? [];
      for (const side of ['front', 'back'] as const) {
        const firstWagon = side === 'front' ? a[0] : a.at(-1);
        const secondWagon = side === 'front' ? b[0] : b.at(-1);
        if (!firstWagon || !secondWagon) continue;
        candidates.push({
          params: { family: 'swap', first, second, side, firstWagon, secondWagon },
          goal: {
            conditions: [
              { kind: side, locationId: first, wagonIds: [secondWagon] },
              { kind: side, locationId: second, wagonIds: [firstWagon] },
            ],
          },
          wagonIds: [firstWagon, secondWagon],
          sourceLocationIds: [first, second],
          targetLocationIds: [second, first],
        });
      }
    }
  }

  // Sammeln: vorderste Wagen zweier Standorte in einen dritten.
  for (const target of locationIds) {
    const sources = locationIds.filter((id) => id !== target && (seq.get(id) ?? []).length > 0);
    for (const [i, s1] of sources.entries()) {
      for (const s2 of sources.slice(i + 1)) {
        const w1 = seq.get(s1)?.[0];
        const w2 = seq.get(s2)?.[0];
        if (!w1 || !w2) continue;
        const items = [
          { wagon: w1, source: s1 },
          { wagon: w2, source: s2 },
        ];
        candidates.push({
          params: { family: 'collect', target, items },
          goal: {
            conditions: [
              { kind: 'contains', locationId: target, wagonIds: items.map((item) => item.wagon) },
            ],
          },
          wagonIds: items.map((item) => item.wagon),
          sourceLocationIds: [s1, s2],
          targetLocationIds: [target],
        });
      }
    }
  }

  // Zugbildung: drei zufällig gezogene Wagen in fester Reihenfolge ab der Zufahrt eines Standorts.
  const allWagons = [...located.keys()];
  if (allWagons.length >= 3) {
    for (const target of locationIds) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const wagons = shuffle(rng, allWagons).slice(0, 3);
        candidates.push({
          params: { family: 'train', target, wagons },
          goal: { conditions: [{ kind: 'front', locationId: target, wagonIds: wagons }] },
          wagonIds: wagons,
          sourceLocationIds: [...new Set(wagons.map((wagon) => located.get(wagon) ?? ''))],
          targetLocationIds: [target],
        });
      }
    }
  }

  // Bauart sammeln: alle Wagen einer Bauart (2–3 Stück) in einen Standort.
  const byType = new Map<string, string[]>();
  for (const wagon of allWagons) {
    const type = vehicles.get(wagon)?.vehicleType.trim() ?? '';
    if (type) byType.set(type, [...(byType.get(type) ?? []), wagon]);
  }
  for (const [vehicleType, wagons] of byType) {
    if (wagons.length < 2 || wagons.length > 3) continue;
    for (const target of locationIds) {
      candidates.push({
        params: { family: 'type', target, vehicleType, wagons },
        goal: { conditions: [{ kind: 'contains', locationId: target, wagonIds: wagons }] },
        wagonIds: wagons,
        sourceLocationIds: [...new Set(wagons.map((wagon) => located.get(wagon) ?? ''))],
        targetLocationIds: [target],
      });
    }
  }
  return candidates;
}

/** Abwechslung: je Familie mischen, dann reihum in zufälliger Familienreihenfolge ziehen. */
function interleaveFamilies(rng: Rng, candidates: readonly Candidate[]): Candidate[] {
  const byFamily = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const family = candidate.params.family;
    byFamily.set(family, [...(byFamily.get(family) ?? []), candidate]);
  }
  const queues = shuffle(rng, [...byFamily.keys()].sort()).map((family) =>
    shuffle(rng, byFamily.get(family) ?? []),
  );
  const result: Candidate[] = [];
  for (let round = 0; result.length < candidates.length; round++) {
    for (const queue of queues) {
      const next = queue[round];
      if (next) result.push(next);
    }
  }
  return result;
}

export function generateOrders(input: OrderInput): OrderResult {
  const now = input.now ?? (() => performance.now());
  const started = now();
  const totalTimeMs = input.totalTimeMs ?? 30_000;
  const budget = input.budget ?? defaultCandidateBudget;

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
  const locoIds = input.locomotives
    .map((entry) => entry.vehicleId)
    .filter((id) => model.vehicles.has(id));
  if (locoIds.length === 0) return { status: 'invalid', message: 'Keine Lok im Betriebstag.' };

  const rng = createRng(input.seed);
  const vehicles = new Map(input.vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const candidates = interleaveFamilies(
    rng,
    enumerateCandidates(model, state, locationIds, vehicles, rng),
  );
  const locationName = new Map(
    input.content.locations.map((location) => [location.id, location.name]),
  );
  const names = {
    location: (id: string) => locationName.get(id) ?? id,
    wagon: (id: string) => {
      const vehicle = vehicles.get(id);
      return vehicle ? [vehicle.name, vehicle.number].filter(Boolean).join(' ') : id;
    },
  };
  const perLoco: SolveBudget = {
    ...budget,
    maxNodes: Math.max(1, Math.floor(budget.maxNodes / locoIds.length)),
    timeMs: budget.timeMs / locoIds.length,
  };

  const stats: OrderStats = {
    candidates: candidates.length,
    examined: 0,
    solved: 0,
    unsolvable: 0,
    unknown: 0,
    filtered: 0,
  };
  const offers: OrderOffer[] = [];
  const seen = new Set<string>();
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
    if (goalSatisfied(model, state, candidate.goal)) continue;
    stats.examined += 1;
    input.onProgress?.({
      examined: stats.examined,
      candidates: candidates.length,
      found: offers.length,
    });

    const eligible: string[] = [];
    let best: OrderSolution | null = null;
    let anyUnknown = false;
    for (const locoId of locoIds) {
      const result = solve(model, state, candidate.goal, [locoId], perLoco, now);
      if (result.status === 'UNKNOWN') anyUnknown = true;
      if (result.status !== 'SOLVED' || result.moves.length === 0) continue;
      const checked = replay(
        input.content,
        input.system,
        model,
        state,
        result.moves,
        candidate.goal,
      );
      if (!checked.ok) continue; // Modellfehler: nie anbieten.
      eligible.push(locoId);
      if (!best || result.moves.length < best.moves.length) {
        best = { locoId, moves: result.moves, optimal: result.optimal };
      }
    }
    if (!best) {
      if (anyUnknown) stats.unknown += 1;
      else stats.unsolvable += 1;
      continue;
    }
    stats.solved += 1;
    const difficulty = difficultyOf(best.moves.length);
    if (input.difficulties.length > 0 && !input.difficulties.includes(difficulty)) {
      stats.filtered += 1;
      continue;
    }
    offers.push({
      id: `${input.stateRevision}-${input.seed}-${offers.length + 1}`,
      family: candidate.params.family,
      params: candidate.params,
      text: orderText(candidate.params, names),
      goal: candidate.goal,
      wagonIds: candidate.wagonIds,
      sourceLocationIds: candidate.sourceLocationIds,
      targetLocationIds: candidate.targetLocationIds,
      eligibleLocoIds: eligible,
      solution: best,
      difficulty,
      sourceRevision: input.stateRevision,
      seed: input.seed,
      generatorVersion,
      solverVersion,
    });
  }
  return { status: 'ok', offers, stats, timedOut };
}
