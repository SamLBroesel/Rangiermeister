import { describe, expect, it } from 'vitest';
import {
  checkCapturedState,
  endStatus,
  placementsFromState,
  sequencesFromPlacements,
  solutionEndState,
  unmetGoal,
} from '../src/domain/session/gameState';
import type { Placement, SessionVehicle } from '../src/domain/session/session';
import type { Goal } from '../src/domain/shunting/goal';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, stateFromPlacements } from '../src/domain/shunting/state';
import { solve } from '../src/solver/solver';
import { reevaluateOffer } from '../src/generator/reevaluate';
import { generateOrders } from '../src/generator/orders';
import { vehicle } from './fixtures/setupLayout';
import { shuntingLayout, system } from './fixtures/shuntingLayout';

const vehicles: SessionVehicle[] = [
  vehicle('L', 'locomotive', 110),
  vehicle('W1', 'wagon', 100),
  vehicle('W2', 'wagon', 100),
];
const placements: Placement[] = [
  { vehicleId: 'L', locationId: 'G1', slotId: 'G1-0', offsetMm: 0 },
  { vehicleId: 'W1', locationId: 'G1', slotId: 'G1-110', offsetMm: 110 },
  { vehicleId: 'W2', locationId: 'G2', slotId: 'G2-0', offsetMm: 0 },
];
const content = shuntingLayout().content;
const model = createModel(buildNetwork(content, system), vehicles);
const start = stateFromPlacements(model, placements);
const name = (id: string) => id;

describe('Spielende', () => {
  it('frei, nach Aufträgen, nach Dauer', () => {
    expect(endStatus(undefined, 9, null, 0)).toEqual({ reached: false, progress: null });
    expect(endStatus({ kind: 'orders', count: 3 }, 2, null, 0)).toEqual({
      reached: false,
      progress: '2 von 3 Aufträgen erledigt',
    });
    expect(endStatus({ kind: 'orders', count: 3 }, 3, null, 0).reached).toBe(true);
    const at = '2026-12-11T10:00:00.000Z';
    const t0 = Date.parse(at);
    expect(endStatus({ kind: 'duration', minutes: 60 }, 0, at, t0 + 15 * 60_000)).toEqual({
      reached: false,
      progress: 'noch 45 von 60 Minuten',
    });
    expect(endStatus({ kind: 'duration', minutes: 60 }, 0, at, t0 + 60 * 60_000).reached).toBe(
      true,
    );
  });
});

describe('Erfasster Zustand', () => {
  it('Folgen und Stellplatzliste sind ineinander überführbar', () => {
    const back = placementsFromState(model, start);
    expect(stateFromPlacements(model, back)).toEqual(start);
    expect(sequencesFromPlacements(content, back).get('G1')).toEqual(['L', 'W1']);
    expect(back.every((p) => p.slotId === '')).toBe(true);
  });

  it('meldet fehlende, doppelte Fahrzeuge und Überbelegung', () => {
    expect(checkCapturedState(content, model, placements, name)).toEqual([]);
    expect(checkCapturedState(content, model, placements.slice(1), name)).toEqual(['L fehlt.']);
    const twice = [...placements, { ...placements[0]!, locationId: 'G2' }];
    expect(checkCapturedState(content, model, twice, name)).toContain('L steht mehrfach.');
    const big = createModel(buildNetwork(content, system), [
      ...vehicles,
      vehicle('W9', 'wagon', 400),
    ]);
    const crowded = [...placements, { vehicleId: 'W9', locationId: 'G1', slotId: '', offsetMm: 0 }];
    expect(checkCapturedState(content, big, crowded, name).join()).toMatch(/überbelegt/);
  });

  it('Endzustand der Musterlösung erfüllt das Ziel; Abweichungen werden benannt', () => {
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W1'] }] };
    expect(unmetGoal(content, model, start, goal, name)).toEqual([
      '„Gleis 2“: ab der Zufahrt zuerst W1.',
    ]);
    const result = solve(model, start, goal, ['L']);
    if (result.status !== 'SOLVED') throw new Error();
    const end = solutionEndState(model, start, result.moves);
    if (!end) throw new Error();
    expect(unmetGoal(content, model, end, goal, name)).toEqual([]);
  });
});

describe('Neu lösen mit unverändertem Ziel', () => {
  it('liefert eine geprüfte Lösung oder meldet, dass das Ziel schon erfüllt ist', () => {
    const input = {
      content,
      system,
      vehicles,
      locomotives: [{ vehicleId: 'L', traitId: 'trait-01' }],
      placements,
      stateRevision: 1,
      budget: { maxNodes: 20_000, timeMs: 60_000, breadthShare: 1 },
    };
    const generated = generateOrders({ ...input, seed: 2, count: 1, difficulties: [] });
    if (generated.status !== 'ok') throw new Error();
    const offer = generated.offers[0];
    if (!offer) throw new Error();
    const again = reevaluateOffer({ ...input, stateRevision: 2, offer, id: 'r', seed: 1 });
    expect(again.status).toBe('solved');
    if (again.status !== 'solved') return;
    expect(again.offer.goal).toEqual(offer.goal);
    expect(again.offer.text).toBe(offer.text);
    expect(again.offer.sourceRevision).toBe(2);
    const solution = again.offer.solutions.L;
    if (!solution) throw new Error();
    const end = solutionEndState(model, start, solution.moves);
    if (!end) throw new Error();
    const done = reevaluateOffer({
      ...input,
      placements: placementsFromState(model, end),
      offer,
      id: 's',
      seed: 1,
    });
    expect(done.status).toBe('satisfied');
  });
});
