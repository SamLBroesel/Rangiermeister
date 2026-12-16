// Suchtechniken des Solvers (Arbeitspaket „Schnellere Suche“, 16.12.2026).
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/meine-rangieranlage.json';
import type { Placement, SessionLocomotive, SessionVehicle } from '../src/domain/session/session';
import { createRng } from '../src/domain/random';
import { goalEstimate, goalEstimator, goalSatisfied } from '../src/domain/shunting/goal';
import { possibleMoves, type ShuntingState } from '../src/domain/shunting/state';
import type { LayoutContent } from '../src/domain/track/layout';
import {
  candidateFromParams,
  createContext,
  enumerateParams,
  interleaveFamilies,
} from '../src/generator/orders';
import { requireTrackSystem } from '../src/library/trackSystems';

const input = {
  content: fixture.layout as unknown as LayoutContent,
  system: requireTrackSystem('maerklin-c'),
  vehicles: fixture.vehicles as unknown as SessionVehicle[],
  locomotives: fixture.locomotives as SessionLocomotive[],
  placements: fixture.placements as Placement[],
  stateRevision: 1,
};

describe('Schätzfunktion', () => {
  it('vorbereitete Form liefert dasselbe wie die einfache (Zufallszustände, alle Auftragsarten)', () => {
    const created = createContext(input);
    if (created.status !== 'ok') throw new Error(created.message);
    const { context } = created;
    const rng = createRng(3);
    const candidates = interleaveFamilies(rng, enumerateParams(context, rng))
      .map((params) => candidateFromParams(context, params))
      .slice(0, 40);
    // Zufallsspaziergang durch erreichbare Zustände.
    const states: ShuntingState[] = [context.state];
    let state = context.state;
    for (let i = 0; i < 200; i++) {
      const moves = possibleMoves(context.model, state, context.locoIds);
      const pick = moves[Math.floor(rng() * moves.length)];
      if (!pick) break;
      state = pick.next;
      states.push(state);
    }
    for (const candidate of candidates) {
      const fast = goalEstimator(context.model, candidate.goal);
      for (const s of states) {
        expect(fast(s)).toBe(goalEstimate(context.model, s, candidate.goal));
        if (goalSatisfied(context.model, s, candidate.goal)) expect(fast(s)).toBe(0);
      }
    }
  });
});
