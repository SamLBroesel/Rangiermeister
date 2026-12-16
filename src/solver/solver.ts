// Solver (docs/Machbarkeitspruefung.md): Suche im Zustandsraum des Rangiermodells.
//
// 1. Breitensuche bis zu einem Teilbudget: liefert die kürzeste Lösung (Zahl der Fahrten) im
//    Modell, dann gilt „kürzeste Lösung nachgewiesen“.
// 2. Danach gerichtete Bestensuche (Fahrten + 2 × Schätzwert), Lösung ohne Kürzeste-Aussage.
// Erschöpft eine der Suchen alle erreichbaren Zustände, ist das Ziel im Modell UNSOLVABLE.
// Endet das Budget vorher: UNKNOWN. UNKNOWN wird nie als lösbar angeboten.
import {
  goalDistance,
  goalEstimator,
  goalSatisfied,
  trappedLocos,
  type Goal,
} from '../domain/shunting/goal';
import { noRule, type MoveRule } from '../domain/shunting/rules';
import {
  possibleMoves,
  type Move,
  type ShuntingModel,
  type ShuntingState,
} from '../domain/shunting/state';

export const solverVersion = 'solver-3';

export interface SolveBudget {
  /** Höchstzahl expandierter Zustände (deterministisch). */
  maxNodes: number;
  /** Zeitbudget in ms (Startwert 3000 je Kandidat). */
  timeMs: number;
  /** Anteil der Knoten für die Breitensuche (0…1). */
  breadthShare?: number;
  /** Gewicht des Schätzwerts in der Bestensuche (Messung). */
  weight?: number;
  /** Schätzfunktion der Bestensuche (Messung). */
  heuristic?: 'count' | 'blockers';
  /** Makrofahrten in der Bestensuche (Leerfahrten innerhalb eines Schritts). */
  macro?: boolean;
}

/** Höchstzahl per Leerfahrt erreichbarer Zustände je Schritt (mehrere Loks). */
const maxMembers = 400;

export const defaultBudget: SolveBudget = { maxNodes: 60_000, timeMs: 3000, breadthShare: 0.3 };

export interface SolveStats {
  expanded: number;
  phase: 'breadth' | 'bestFirst';
}

export type SolveResult =
  | { status: 'SOLVED'; moves: Move[]; optimal: boolean; stats: SolveStats }
  | { status: 'UNSOLVABLE'; reason: string; stats: SolveStats }
  | { status: 'UNKNOWN'; reason: string; stats: SolveStats };

interface SearchNode {
  key: string;
  state: ShuntingState;
  tag: string;
  /** Schlüssel je Abschnitt (für den schrittweisen Aufbau des Nachfolgerschlüssels). */
  parts: string[];
}

/** Alle Fahrzeug-IDs, die im Ziel vorkommen. */
function goalVehicleIds(goal: Goal): Set<string> {
  const ids = new Set<string>();
  for (const condition of goal.conditions) {
    if (condition.kind === 'vehicleIn') {
      ids.add(condition.vehicleId);
      continue;
    }
    for (const id of condition.wagonIds) ids.add(id);
    if (condition.kind === 'reordered') for (const id of condition.notOrder) ids.add(id);
  }
  return ids;
}

/**
 * Zustandsreduktion: Wagen, die im Ziel nicht vorkommen, sind bei gleicher Länge austauschbar
 * (Fahrten, Platzbedarf und Fahrregeln hängen nur von Lage und Länge ab, nie von der Kennung).
 * Im Schlüssel steht für sie nur ihre Länge; Loks und Zielwagen erhalten ein eigenes Kürzel. Zwei
 * Zustände mit gleichem Schlüssel haben dann gleich lange Wege zum Ziel, daher bleiben Kürzeste-
 * und Unlösbarkeitsaussagen gültig.
 */
export function vehicleTokens(model: ShuntingModel, goal: Goal): Map<string, string> {
  const keep = goalVehicleIds(goal);
  const tokens = new Map<string, string>();
  // Kurze Kürzel statt langer Kennungen (UUID): kürzere Schlüssel, weniger Speicher.
  let index = 0;
  for (const vehicle of model.vehicles.values()) {
    tokens.set(
      vehicle.id,
      vehicle.kind === 'wagon' && !keep.has(vehicle.id)
        ? `=${vehicle.lengthMm}`
        : `#${(index++).toString(36)}`,
    );
  }
  return tokens;
}

interface Visit {
  parent: string | null;
  /** Fahrten vom Vorgänger hierher (Breitensuche: eine; Makrofahrt: Leerfahrten und eine Fahrt). */
  moves: readonly Move[];
}

function reconstruct(visits: Map<string, Visit>, key: string, tail: readonly Move[] = []): Move[] {
  const parts: (readonly Move[])[] = [tail];
  let current: string | null = key;
  while (current !== null) {
    const visit = visits.get(current);
    if (!visit || visit.moves.length === 0) break;
    parts.push(visit.moves);
    current = visit.parent;
  }
  return parts.reverse().flat();
}

interface HeapItem<T> {
  priority: number;
  order: number;
  value: T;
}

/** Binärer Min-Heap mit stabiler Reihenfolge (Einfügezähler als Gleichstandsregel). */
class Heap<T> {
  private items: HeapItem<T>[] = [];
  private counter = 0;
  get size() {
    return this.items.length;
  }
  push(priority: number, value: T) {
    this.items.push({ priority, order: this.counter++, value });
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.less(index, parent)) break;
      this.swap(index, parent);
      index = parent;
    }
  }
  pop(): T | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (!top || !last) return undefined;
    if (this.items.length > 0) {
      this.items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.items.length && this.less(left, smallest)) smallest = left;
        if (right < this.items.length && this.less(right, smallest)) smallest = right;
        if (smallest === index) break;
        this.swap(index, smallest);
        index = smallest;
      }
    }
    return top.value;
  }
  private item(index: number): HeapItem<T> {
    const item = this.items[index];
    if (!item) throw new Error('Heap-Index außerhalb');
    return item;
  }
  private swap(i: number, j: number) {
    const a = this.item(i);
    this.items[i] = this.item(j);
    this.items[j] = a;
  }
  private less(i: number, j: number) {
    const a = this.item(i);
    const b = this.item(j);
    return a.priority < b.priority || (a.priority === b.priority && a.order < b.order);
  }
}

export function solve(
  model: ShuntingModel,
  start: ShuntingState,
  goal: Goal,
  locoIds: readonly string[],
  budget: SolveBudget = defaultBudget,
  now: () => number = () => performance.now(),
  rule: MoveRule = noRule,
): SolveResult {
  const deadline = now() + budget.timeMs;
  const breadthNodes = Math.floor(budget.maxNodes * (budget.breadthShare ?? 0.3));

  if (locoIds.length === 0) {
    return {
      status: 'UNSOLVABLE',
      reason: 'Keine Lok verfügbar.',
      stats: { expanded: 0, phase: 'breadth' },
    };
  }
  if (goalSatisfied(model, start, goal)) {
    return { status: 'SOLVED', moves: [], optimal: true, stats: { expanded: 0, phase: 'breadth' } };
  }

  // Erreicht erst, wenn zusätzlich keine Lok eingesperrt ist (außer unbeteiligten Loks, die es schon
  // zu Beginn waren; vgl. newlyTrappedLoco, hier für alle Loks der Suche).
  const trappedBefore = new Set(trappedLocos(model, start).filter((id) => !locoIds.includes(id)));
  // Ein Schätzwert ist genau dann 0, wenn das Ziel erfüllt ist; liegt er vor, spart er die Prüfung.
  const satisfiedBy = goalEstimator(model, goal);
  const reached = (state: ShuntingState, estimate?: number) =>
    !state.turn &&
    (estimate === undefined ? goalSatisfied(model, state, goal) : estimate === 0) &&
    trappedLocos(model, state).every((id) => trappedBefore.has(id));

  // Schlüssel: je Abschnitt die Folge der Kennungen bzw. Längen (siehe vehicleTokens), dazu
  // Wendehalt und Marke der Fahrregeln. Unveränderte Abschnitte übernimmt der Nachfolger.
  const tokens = vehicleTokens(model, goal);
  const segmentKey = (list: readonly string[]) => {
    let key = '';
    for (const id of list) key += (tokens.get(id) ?? id) + ',';
    return key;
  };
  const partsOf = (state: ShuntingState, parent?: SearchNode) =>
    state.segments.map((list, index) =>
      parent && parent.state.segments[index] === list
        ? (parent.parts[index] ?? '')
        : segmentKey(list),
    );
  const keyOf = (state: ShuntingState, parts: readonly string[], tag: string) =>
    `${parts.join('|')}${state.turn ? `~${state.turn.segment}:${segmentKey(state.turn.ids)}` : ''}#${tag}`;
  const startParts = partsOf(start);
  const startKey = keyOf(start, startParts, rule.initial);

  // Phase 1: Breitensuche. Der Suchzustand umfasst die Marke der Fahrregeln.
  let visits = new Map<string, Visit>([[startKey, { parent: null, moves: [] }]]);
  const queue: SearchNode[] = [
    { key: startKey, state: start, tag: rule.initial, parts: startParts },
  ];
  let expanded = 0;
  let head = 0;
  while (head < queue.length) {
    if (expanded >= breadthNodes) break;
    if ((expanded & 255) === 0 && now() > deadline) {
      return {
        status: 'UNKNOWN',
        reason: 'Zeitbudget erschöpft.',
        stats: { expanded, phase: 'breadth' },
      };
    }
    const entry = queue[head++];
    if (!entry) break;
    const { key, state, tag } = entry;
    expanded += 1;
    for (const { move, next, wagons, pullable } of possibleMoves(model, state, locoIds)) {
      const nextTag = rule.next(tag, { move, wagons, pullable });
      if (nextTag === null) continue;
      const parts = partsOf(next, entry);
      const nextKey = keyOf(next, parts, nextTag);
      if (visits.has(nextKey)) continue;
      visits.set(nextKey, { parent: key, moves: [move] });
      if (reached(next)) {
        return {
          status: 'SOLVED',
          moves: reconstruct(visits, nextKey),
          optimal: true,
          stats: { expanded, phase: 'breadth' },
        };
      }
      queue.push({ key: nextKey, state: next, tag: nextTag, parts });
    }
  }
  if (head >= queue.length) {
    return {
      status: 'UNSOLVABLE',
      reason: 'Alle im Modell erreichbaren Zustände geprüft, keiner erfüllt das Ziel.',
      stats: { expanded, phase: 'breadth' },
    };
  }

  // Phase 2: gerichtete Bestensuche mit dem restlichen Budget.
  const weight = budget.weight ?? 3;
  const estimate =
    budget.heuristic === 'count'
      ? (state: ShuntingState) => goalDistance(model, state, goal)
      : satisfiedBy;
  visits = new Map<string, Visit>([[startKey, { parent: null, moves: [] }]]);
  const depth = new Map<string, number>([[startKey, 0]]);
  const heap = new Heap<SearchNode>();
  heap.push(weight * estimate(start), {
    key: startKey,
    state: start,
    tag: rule.initial,
    parts: startParts,
  });
  const unknown = (reason: string): SolveResult => ({
    status: 'UNKNOWN',
    reason,
    stats: { expanded, phase: 'bestFirst' },
  });
  // Makrofahrten: Leerfahrten der Lok (keine Wagen bewegt) werden innerhalb eines Schritts
  // vollständig durchsucht; jeder Suchschritt endet mit einer Fahrt, die Wagen bewegt. So landen
  // reine Umsetzfahrten nicht einzeln in der Suche, und jeder Schritt ändert die Wagenlage.
  // Nur mit einer Lok: Mit mehreren wären Leerfahrten aller Loks je Schritt zu durchsuchen.
  const macro = budget.macro ?? locoIds.length === 1;
  let complete = true;
  while (heap.size > 0) {
    if (expanded >= budget.maxNodes) return unknown('Knotenbudget erschöpft.');
    if ((expanded & 255) === 0 && now() > deadline) return unknown('Zeitbudget erschöpft.');
    const entry = heap.pop();
    if (!entry) break;
    const base = depth.get(entry.key) ?? 0;
    // Mitglieder: der Zustand selbst und alles, was per Leerfahrten erreichbar ist.
    const members: { node: SearchNode; path: Move[] }[] = [{ node: entry, path: [] }];
    const seenMembers = new Set<string>([entry.key]);
    for (let index = 0; index < members.length; index++) {
      const member = members[index];
      if (!member) break;
      if (expanded >= budget.maxNodes) return unknown('Knotenbudget erschöpft.');
      if ((expanded & 255) === 0 && now() > deadline) return unknown('Zeitbudget erschöpft.');
      const { node, path } = member;
      expanded += 1;
      if (index > 0 && reached(node.state)) {
        return {
          status: 'SOLVED',
          moves: reconstruct(visits, entry.key, path),
          optimal: false,
          stats: { expanded, phase: 'bestFirst' },
        };
      }
      for (const { move, next, wagons, pullable } of possibleMoves(model, node.state, locoIds)) {
        const nextTag = rule.next(node.tag, { move, wagons, pullable });
        if (nextTag === null) continue;
        const parts = partsOf(next, node);
        const nextKey = keyOf(next, parts, nextTag);
        const light = macro && wagons.length === 0;
        if (light) {
          if (seenMembers.has(nextKey) || visits.has(nextKey)) continue;
          if (members.length >= maxMembers) {
            complete = false;
            continue;
          }
          seenMembers.add(nextKey);
          members.push({
            node: { key: nextKey, state: next, tag: nextTag, parts },
            path: [...path, move],
          });
          continue;
        }
        if (visits.has(nextKey)) continue;
        const moves = [...path, move];
        visits.set(nextKey, { parent: entry.key, moves });
        const g = base + moves.length;
        depth.set(nextKey, g);
        const h = estimate(next);
        if (reached(next, h)) {
          return {
            status: 'SOLVED',
            moves: reconstruct(visits, nextKey),
            optimal: false,
            stats: { expanded, phase: 'bestFirst' },
          };
        }
        heap.push(g + weight * h, {
          key: nextKey,
          state: next,
          tag: nextTag,
          parts,
        });
      }
    }
  }
  if (!complete) return unknown('Suche ohne Ergebnis, aber nicht vollständig.');
  return {
    status: 'UNSOLVABLE',
    reason: 'Alle im Modell erreichbaren Zustände geprüft, keiner erfüllt das Ziel.',
    stats: { expanded, phase: 'bestFirst' },
  };
}
