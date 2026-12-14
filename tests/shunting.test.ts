import { describe, expect, it } from 'vitest';
import { buildNetwork, type Network } from '../src/domain/shunting/network';
import { goalSatisfied, type Goal } from '../src/domain/shunting/goal';
import {
  createModel,
  locationSequence,
  possibleMoves,
  stateFromPlacements,
  stateKey,
  wagonSequence,
  type ShuntingModel,
  type ShuntingState,
} from '../src/domain/shunting/state';
import { solve } from '../src/solver/solver';
import { replay } from '../src/solver/replay';
import { shuntingLayout, system } from './fixtures/shuntingLayout';
import { vehicle } from './fixtures/setupLayout';
import type { Placement } from '../src/domain/session/session';

const vehicles = [
  vehicle('L', 'locomotive', 110),
  vehicle('W1', 'wagon', 100),
  vehicle('W2', 'wagon', 100),
  vehicle('W3', 'wagon', 100),
];

function setup(headshunt = 2) {
  const fixture = shuntingLayout(headshunt);
  const network = buildNetwork(fixture.content, system);
  const model = createModel(network, vehicles);
  return { fixture, network, model };
}

function place(entries: [string, string, number][]): Placement[] {
  return entries.map(([vehicleId, locationId, offsetMm]) => ({
    vehicleId,
    locationId,
    slotId: `${locationId}-${offsetMm}`,
    offsetMm,
  }));
}

/** Erschöpfende Referenzsuche: kürzeste Fahrtenzahl zu jedem erreichbaren Zustand. */
function reachable(model: ShuntingModel, start: ShuntingState) {
  const distance = new Map<string, { depth: number; state: ShuntingState }>([
    [stateKey(start), { depth: 0, state: start }],
  ]);
  let frontier = [start];
  for (let depth = 1; frontier.length > 0; depth++) {
    const next: ShuntingState[] = [];
    for (const state of frontier) {
      for (const { next: successor } of possibleMoves(model, state, ['L'])) {
        const key = stateKey(successor);
        if (distance.has(key)) continue;
        distance.set(key, { depth, state: successor });
        next.push(successor);
      }
    }
    frontier = next;
  }
  return distance;
}

describe('Abschnittsnetz', () => {
  it('teilt an Weichen und Standortgrenzen und kennt nur gültige Fahrwege', () => {
    const { network } = setup();
    expect(network.segments.map((segment) => [segment.locationId, segment.capacityMm])).toEqual([
      [null, 454],
      ['G1', 454],
      ['G2', 454],
    ]);
    const [head, g1, g2] = network.segments;
    // Vom Ausziehgleis in beide Gleise, von den Gleisen nur zurück ins Ausziehgleis (keine Spitzkehre).
    expect(network.routes.get(`${head!.id}:a`)?.map((route) => route.toSegment)).toEqual([
      g1!.id,
      g2!.id,
    ]);
    expect(network.routes.get(`${g1!.id}:a`)?.map((route) => route.toSegment)).toEqual([head!.id]);
    expect(network.routes.get(`${g2!.id}:a`)?.map((route) => route.toSegment)).toEqual([head!.id]);
    expect(network.routes.get(`${g1!.id}:b`)).toEqual([]);
    expect(network.locations.get('G1')).toEqual({ segmentId: g1!.id, accessEnd: 'a' });
  });
});

describe('Rangierzustand', () => {
  it('ordnet Stellplätze ab der Zufahrt und filtert Loks aus der Wagenfolge', () => {
    const { model } = setup();
    const state = stateFromPlacements(
      model,
      place([
        ['W2', 'G1', 220],
        ['L', 'G1', 0],
        ['W1', 'G1', 110],
      ]),
    );
    expect(locationSequence(model, state, 'G1')).toEqual(['L', 'W1', 'W2']);
    expect(wagonSequence(model, state, 'G1')).toEqual(['W1', 'W2']);
  });

  it('dreht die Folge, wenn die Zufahrt an Ende b liegt', () => {
    const network: Network = {
      segments: [
        {
          id: 'S1',
          pieceIds: [],
          ends: { a: { pieceId: 'x', portId: 'A' }, b: { pieceId: 'x', portId: 'B' } },
          deadEnd: { a: true, b: false },
          capacityMm: 500,
          locationId: 'X',
          wagonsAllowed: true,
        },
      ],
      segmentIndex: new Map([['S1', 0]]),
      routes: new Map(),
      locations: new Map([['X', { segmentId: 'S1', accessEnd: 'b' }]]),
    };
    const model = createModel(network, vehicles);
    const state = stateFromPlacements(
      model,
      place([
        ['W1', 'X', 0],
        ['W2', 'X', 110],
      ]),
    );
    expect(state.segments[0]).toEqual(['W2', 'W1']);
    expect(wagonSequence(model, state, 'X')).toEqual(['W1', 'W2']);
  });

  it('schiebt Fahrzeuge vor der Lok mit, nimmt dahinter 0…n Wagen mit und prüft die Länge', () => {
    const { model } = setup();
    const start = stateFromPlacements(
      model,
      place([
        ['L', 'G1', 0],
        ['W1', 'G1', 110],
        ['W2', 'G1', 220],
        ['W3', 'G2', 0],
      ]),
    );
    const moves = possibleMoves(model, start, ['L']);
    // Lok fährt allein, mit W1 oder mit W1+W2 ins Ausziehgleis (454 mm reichen für 310 mm).
    expect(moves.map(({ move }) => move.pulled)).toEqual([0, 1, 2]);
    const withTwo = moves[2]!.next;
    // Einfahrt über Ende a: die Lok fährt voraus und steht am tiefsten, die Wagen folgen.
    expect(withTwo.segments[0]).toEqual(['W2', 'W1', 'L']);
    expect(wagonSequence(model, withTwo, 'G1')).toEqual([]);
  });

  it('lässt keine Fahrt zu, deren Verband nicht ins Ziel passt', () => {
    const { model } = setup(1);
    const start = stateFromPlacements(
      model,
      place([
        ['L', 'G1', 0],
        ['W1', 'G1', 110],
        ['W2', 'G1', 220],
      ]),
    );
    const capacity = model.network.segments[0]!.capacityMm;
    for (const { move } of possibleMoves(model, start, ['L'])) {
      expect(110 + move.pulled * 100).toBeLessThanOrEqual(capacity);
    }
  });
});

describe('Solver', () => {
  const startPlacements = place([
    ['L', 'G1', 0],
    ['W1', 'G1', 110],
    ['W2', 'G1', 220],
    ['W3', 'G2', 0],
  ]);

  it('löst einen Einzeltransport, und das Replay bestätigt die Lösung', () => {
    const { fixture, model } = setup();
    const start = stateFromPlacements(model, startPlacements);
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W2'] }] };
    const result = solve(model, start, goal, ['L']);
    expect(result.status).toBe('SOLVED');
    if (result.status !== 'SOLVED') return;
    expect(result.optimal).toBe(true);
    const checked = replay(fixture.content, system, model, start, result.moves, goal);
    expect(checked.ok).toBe(true);
  });

  it('findet zu jedem erreichbaren Zielzustand die kürzeste Lösung (Vergleich mit Referenzsuche)', () => {
    const { fixture, model } = setup();
    const start = stateFromPlacements(model, startPlacements);
    const all = reachable(model, start);
    let compared = 0;
    for (const { depth, state } of all.values()) {
      if (depth === 0 || state.segments[0]!.length > 0) continue; // nur abbildbare Zustände
      const goal: Goal = {
        conditions: ['G1', 'G2'].map((locationId) => ({
          kind: 'exact' as const,
          locationId,
          wagonIds: wagonSequence(model, state, locationId),
        })),
      };
      const reference = Math.min(
        ...[...all.values()]
          .filter((entry) => goalSatisfied(model, entry.state, goal))
          .map((entry) => entry.depth),
      );
      const result = solve(model, start, goal, ['L'], {
        maxNodes: 100_000,
        timeMs: 30_000,
        breadthShare: 1,
      });
      expect(result.status).toBe('SOLVED');
      if (result.status !== 'SOLVED') continue;
      expect(result.moves.length).toBe(reference);
      expect(replay(fixture.content, system, model, start, result.moves, goal).ok).toBe(true);
      compared++;
    }
    expect(compared).toBeGreaterThan(10);
  });

  it('meldet UNSOLVABLE nur nach erschöpfter Suche', () => {
    // Kurzes Ausziehgleis: Lok + 1 Wagen passen, Lok + 2 Wagen nicht. Die Reihenfolge von zwei
    // Wagen in Gleis 1 lässt sich dann nicht umkehren, wenn Gleis 2 bereits voll ist.
    const { model } = setup(1);
    const extra = [
      vehicle('W4', 'wagon', 100),
      vehicle('W5', 'wagon', 100),
      vehicle('W6', 'wagon', 100),
    ];
    const fullModel = createModel(model.network, [...vehicles, ...extra]);
    const start = stateFromPlacements(
      fullModel,
      place([
        ['L', 'G1', 0],
        ['W1', 'G1', 110],
        ['W2', 'G1', 220],
        ['W3', 'G2', 0],
        ['W4', 'G2', 110],
        ['W5', 'G2', 220],
        ['W6', 'G2', 330],
      ]),
    );
    const goal: Goal = {
      conditions: [{ kind: 'exact', locationId: 'G1', wagonIds: ['W2', 'W1'] }],
    };
    const all = reachable(fullModel, start);
    expect([...all.values()].some((entry) => goalSatisfied(fullModel, entry.state, goal))).toBe(
      false,
    );
    const result = solve(fullModel, start, goal, ['L']);
    expect(result.status).toBe('UNSOLVABLE');
  });

  it('meldet UNKNOWN, wenn das Budget nicht reicht', () => {
    const { model } = setup();
    const start = stateFromPlacements(model, startPlacements);
    const goal: Goal = {
      conditions: [{ kind: 'exact', locationId: 'G2', wagonIds: ['W3', 'W2', 'W1'] }],
    };
    expect(solve(model, start, goal, ['L'], { maxNodes: 3, timeMs: 1000 }).status).toBe('UNKNOWN');
    let calls = 0;
    const clock = () => (calls++ === 0 ? 0 : 10_000);
    expect(solve(model, start, goal, ['L'], { maxNodes: 100_000, timeMs: 5 }, clock).status).toBe(
      'UNKNOWN',
    );
  });

  it('verlangt, dass am Ende alle Fahrzeuge in Standorten stehen', () => {
    const { model } = setup();
    const start = stateFromPlacements(model, startPlacements);
    const parked: ShuntingState = { segments: [['L'], ['W1', 'W2'], ['W3']] };
    expect(goalSatisfied(model, parked, { conditions: [] })).toBe(false);
    expect(goalSatisfied(model, start, { conditions: [] })).toBe(true);
  });
});

describe('Replay', () => {
  const { fixture, model } = setup();
  const start = stateFromPlacements(
    model,
    place([
      ['L', 'G1', 0],
      ['W1', 'G1', 110],
      ['W2', 'G1', 220],
      ['W3', 'G2', 0],
    ]),
  );
  const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W1'] }] };
  const solved = solve(model, start, goal, ['L']);
  if (solved.status !== 'SOLVED') throw new Error('Testvoraussetzung');

  it('weist manipulierte Lösungen zurück', () => {
    const [first, ...rest] = solved.moves;
    const tamper = (change: Partial<typeof first>) => [{ ...first!, ...change }, ...rest];
    expect(replay(fixture.content, system, model, start, tamper({ pulled: 9 }), goal).ok).toBe(
      false,
    );
    expect(replay(fixture.content, system, model, start, tamper({ steps: [] }), goal).ok).toBe(
      false,
    );
    expect(replay(fixture.content, system, model, start, tamper({ locoId: 'W1' }), goal).ok).toBe(
      false,
    );
    expect(replay(fixture.content, system, model, start, solved.moves.slice(0, -1), goal).ok).toBe(
      false,
    );
    const wrongState = { segments: [['W1'], ['L', 'W2'], ['W3']] };
    expect(replay(fixture.content, system, model, wrongState, solved.moves, goal).ok).toBe(false);
  });

  it('weist eine Fahrt in einen zu kurzen Abschnitt zurück', () => {
    // Lok mit einem Wagen im Ausziehgleis fährt nach Gleis 2, in dem bereits W3 steht.
    const parked: ShuntingState = { segments: [['L', 'W1'], [], ['W3']] };
    const move = possibleMoves(model, parked, ['L']).find(
      (entry) => entry.move.pulled === 1 && entry.move.toSegment === model.network.segments[2]!.id,
    )!.move;
    expect(replay(fixture.content, system, model, parked, [move], { conditions: [] }).ok).toBe(
      true,
    );
    // Dasselbe mit einem 300 mm langen W3: 110 + 100 + 300 > 454 mm.
    const longWagon = createModel(model.network, [
      ...vehicles.slice(0, 3),
      vehicle('W3', 'wagon', 300),
    ]);
    const result = replay(fixture.content, system, longWagon, parked, [move], { conditions: [] });
    expect(result).toEqual({ ok: false, step: 1, reason: 'Zielabschnitt zu kurz.' });
  });
});
