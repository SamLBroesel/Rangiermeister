// Solver (docs/Machbarkeitspruefung.md): Suche im Zustandsraum des Rangiermodells.
//
// 1. Breitensuche bis zu einem Teilbudget: liefert die kürzeste Lösung (Zahl der Fahrten) im
//    Modell, dann gilt „kürzeste Lösung nachgewiesen“.
// 2. Danach gerichtete Bestensuche (Fahrten + 2 × Schätzwert), Lösung ohne Kürzeste-Aussage.
// Erschöpft eine der Suchen alle erreichbaren Zustände, ist das Ziel im Modell UNSOLVABLE.
// Endet das Budget vorher: UNKNOWN. UNKNOWN wird nie als lösbar angeboten.
import { goalDistance, goalSatisfied, trappedLocos, type Goal } from '../domain/shunting/goal';
import { noRule, type MoveRule } from '../domain/shunting/rules';
import {
  possibleMoves,
  stateKey,
  type Move,
  type ShuntingModel,
  type ShuntingState,
} from '../domain/shunting/state';

export const solverVersion = 'solver-2';

export interface SolveBudget {
  /** Höchstzahl expandierter Zustände (deterministisch). */
  maxNodes: number;
  /** Zeitbudget in ms (Startwert 3000 je Kandidat). */
  timeMs: number;
  /** Anteil der Knoten für die Breitensuche (0…1). */
  breadthShare?: number;
}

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
}

interface Visit {
  parent: string | null;
  move: Move | null;
}

function reconstruct(visits: Map<string, Visit>, key: string): Move[] {
  const moves: Move[] = [];
  let current: string | null = key;
  while (current !== null) {
    const visit = visits.get(current);
    if (!visit?.move) break;
    moves.push(visit.move);
    current = visit.parent;
  }
  return moves.reverse();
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
  /** Andere Loks, die nur allein umparken dürfen; für sie gelten die Fahrregeln nicht. */
  helperIds: readonly string[] = [],
): SolveResult {
  const helpers = helperIds.filter((id) => !locoIds.includes(id));
  const ruled = (tag: string, option: { move: Move; wagons: string[]; pullable: number }) =>
    locoIds.includes(option.move.locoId) ? rule.next(tag, option) : tag;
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
  const trappedBefore = new Set(
    trappedLocos(model, start).filter((id) => !locoIds.includes(id) && !helpers.includes(id)),
  );
  const reached = (state: ShuntingState) =>
    goalSatisfied(model, state, goal) &&
    trappedLocos(model, state).every((id) => trappedBefore.has(id));

  // Phase 1: Breitensuche. Der Suchzustand umfasst die Marke der Fahrregeln.
  const keyOf = (state: ShuntingState, tag: string) => `${stateKey(state)}#${tag}`;
  const startKey = keyOf(start, rule.initial);
  let visits = new Map<string, Visit>([[startKey, { parent: null, move: null }]]);
  const queue: SearchNode[] = [{ key: startKey, state: start, tag: rule.initial }];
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
    for (const { move, next, wagons, pullable } of possibleMoves(model, state, locoIds, helpers)) {
      const nextTag = ruled(tag, { move, wagons, pullable });
      if (nextTag === null) continue;
      const nextKey = keyOf(next, nextTag);
      if (visits.has(nextKey)) continue;
      visits.set(nextKey, { parent: key, move });
      if (reached(next)) {
        return {
          status: 'SOLVED',
          moves: reconstruct(visits, nextKey),
          optimal: true,
          stats: { expanded, phase: 'breadth' },
        };
      }
      queue.push({ key: nextKey, state: next, tag: nextTag });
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
  visits = new Map<string, Visit>([[startKey, { parent: null, move: null }]]);
  const depth = new Map<string, number>([[startKey, 0]]);
  const heap = new Heap<SearchNode>();
  heap.push(2 * goalDistance(model, start, goal), {
    key: startKey,
    state: start,
    tag: rule.initial,
  });
  while (heap.size > 0) {
    if (expanded >= budget.maxNodes) {
      return {
        status: 'UNKNOWN',
        reason: 'Knotenbudget erschöpft.',
        stats: { expanded, phase: 'bestFirst' },
      };
    }
    if ((expanded & 255) === 0 && now() > deadline) {
      return {
        status: 'UNKNOWN',
        reason: 'Zeitbudget erschöpft.',
        stats: { expanded, phase: 'bestFirst' },
      };
    }
    const entry = heap.pop();
    if (!entry) break;
    const { key, state, tag } = entry;
    expanded += 1;
    const g = (depth.get(key) ?? 0) + 1;
    for (const { move, next, wagons, pullable } of possibleMoves(model, state, locoIds, helpers)) {
      const nextTag = ruled(tag, { move, wagons, pullable });
      if (nextTag === null) continue;
      const nextKey = keyOf(next, nextTag);
      if (visits.has(nextKey)) continue;
      visits.set(nextKey, { parent: key, move });
      depth.set(nextKey, g);
      if (reached(next)) {
        return {
          status: 'SOLVED',
          moves: reconstruct(visits, nextKey),
          optimal: false,
          stats: { expanded, phase: 'bestFirst' },
        };
      }
      heap.push(g + 2 * goalDistance(model, next, goal), {
        key: nextKey,
        state: next,
        tag: nextTag,
      });
    }
  }
  return {
    status: 'UNSOLVABLE',
    reason: 'Alle im Modell erreichbaren Zustände geprüft, keiner erfüllt das Ziel.',
    stats: { expanded, phase: 'bestFirst' },
  };
}
