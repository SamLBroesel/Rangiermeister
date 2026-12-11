import { describe, expect, it } from 'vitest';
import {
  activeConditions,
  applyEventChange,
  defaultEventSettings,
  drawEvent,
  eventDue,
  type EventKind,
  type SessionEvent,
} from '../src/domain/session/events';
import { currentPlayer, sessionEndStatus } from '../src/domain/session/gameState';
import type { Placement, Session, SessionVehicle } from '../src/domain/session/session';
import { createRng } from '../src/domain/random';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, locationSequence, stateFromPlacements } from '../src/domain/shunting/state';
import { vehicle } from './fixtures/setupLayout';
import { shuntingLayout, system } from './fixtures/shuntingLayout';

const content = shuntingLayout().content;
const loco: SessionVehicle = { ...vehicle('L', 'locomotive', 110), sound: true };
const vehicles: SessionVehicle[] = [loco, vehicle('W1', 'wagon', 100), vehicle('W2', 'wagon', 100)];
const placements: Placement[] = [
  { vehicleId: 'L', locationId: 'G1', slotId: '', offsetMm: 0 },
  { vehicleId: 'W1', locationId: 'G1', slotId: '', offsetMm: 110 },
  { vehicleId: 'W2', locationId: 'G2', slotId: '', offsetMm: 0 },
];

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: 's',
    schemaVersion: 1,
    createdAt: '',
    updatedAt: '',
    revision: 1,
    deleted: false,
    status: 'active',
    mode: 'solo',
    layoutId: 'l',
    layoutName: 'Test',
    layoutRevision: 1,
    trackSystemId: system.id,
    layout: content,
    vehicles,
    traits: [{ id: 'trait-01', name: 'Flexible Kupplung', type: 'Positiv', originalText: '' }],
    settings: { locomotiveCount: 1, wagonCount: 2, dieRoll: null, twoAxleShare: 0.6 },
    setup: {
      seed: 1,
      locomotives: [{ vehicleId: 'L', traitId: 'trait-01' }],
      placements,
      compactedLocationIds: [],
    },
    placements,
    stateRevision: 1,
    confirmedAt: null,
    endedAt: null,
    ...overrides,
  };
}

const model = (s: Session) => createModel(buildNetwork(content, system), s.vehicles);
const draw = (kinds: EventKind[], fleet: SessionVehicle[] = [], s = session()) =>
  drawEvent({
    session: s,
    model: model(s),
    fleet,
    traits: [
      { id: 'trait-01', name: 'Flexible Kupplung', type: 'Positiv', originalText: '' },
      { id: 'trait-11', name: 'Schwacher Motor', type: 'Negativ', originalText: '' },
    ],
    completed: 2,
    settings: { ...defaultEventSettings, enabled: true, kinds },
    rng: createRng(7),
    id: 'e',
    now: 'jetzt',
  });

describe('Auslösung', () => {
  const event = (patch: Partial<SessionEvent>): SessionEvent => ({
    id: 'x',
    kind: 'sound',
    status: 'done',
    atCompleted: 0,
    text: '',
    proposedAt: '',
    ...patch,
  });
  it('aus, zu Beginn, nach N, manuell; nie bei offenem Vorschlag', () => {
    expect(eventDue(undefined, [], 0)).toBe(false);
    const on = { ...defaultEventSettings, enabled: true };
    expect(eventDue({ ...on, trigger: { kind: 'start' } }, [], 0)).toBe(true);
    expect(eventDue({ ...on, trigger: { kind: 'start' } }, [event({})], 0)).toBe(false);
    const every2 = { ...on, trigger: { kind: 'afterOrders' as const, count: 2 } };
    expect(eventDue(every2, [], 1)).toBe(false);
    expect(eventDue(every2, [], 2)).toBe(true);
    expect(eventDue(every2, [event({ atCompleted: 2 })], 2)).toBe(false);
    expect(eventDue(every2, [event({ status: 'proposed', atCompleted: 0 })], 4)).toBe(false);
    expect(eventDue({ ...on, trigger: { kind: 'manual' } }, [], 2)).toBe(false);
  });

  it('atmosphärische Bedingungen gelten bis zur vereinbarten Auftragszahl', () => {
    const active = event({ status: 'active', untilCompleted: 3 });
    expect(activeConditions([active], 2)).toHaveLength(1);
    expect(activeConditions([active], 3)).toHaveLength(0);
  });
});

describe('Ereignisse ziehen', () => {
  it('nur anwendbare Ereignisse: Sound nur mit Soundlok, Dampf nur mit Rauch', () => {
    expect(draw(['steam'])).toBeNull();
    expect(draw(['sound'])?.text).toMatch(/Sound bei L/);
    expect(draw(['sound'])?.untilCompleted).toBe(4);
  });

  it('Wagenwechsel nur mit passendem Ersatz aus dem Fuhrpark', () => {
    expect(draw(['wagonChange'])).toBeNull();
    const event = draw(['wagonChange'], [vehicle('N', 'wagon', 90)]);
    expect(event?.change?.add?.vehicle.id).toBe('N');
    const huge = draw(['wagonChange'], [vehicle('H', 'wagon', 2000)]);
    expect(huge).toBeNull();
  });

  it('Lokwechsel zieht eine neue, noch nicht vergebene Eigenschaft', () => {
    const event = draw(['locoChange'], [vehicle('L2', 'locomotive', 100)]);
    expect(event?.change?.trait?.id).toBe('trait-11');
  });
});

describe('Ereignisse anwenden', () => {
  it('Wagenwechsel behält die Position, Abholung entfernt, Ankunft hängt an', () => {
    const s = session();
    const swapped = applyEventChange(s, {
      removeId: 'W1',
      add: { vehicle: vehicle('N', 'wagon', 90), locationId: 'G1', index: 1 },
    });
    const m = model(swapped);
    expect(locationSequence(m, stateFromPlacements(m, swapped.placements), 'G1')).toEqual([
      'L',
      'N',
    ]);
    const picked = applyEventChange(s, { removeId: 'W2' });
    expect(picked.vehicles.map((v) => v.id)).toEqual(['L', 'W1']);
    expect(picked.placements.some((p) => p.vehicleId === 'W2')).toBe(false);
    const arrived = applyEventChange(s, {
      add: { vehicle: vehicle('A', 'wagon', 100), locationId: 'G2', index: 1 },
    });
    const am = model(arrived);
    expect(locationSequence(am, stateFromPlacements(am, arrived.placements), 'G2')).toEqual([
      'W2',
      'A',
    ]);
  });

  it('Lokwechsel ersetzt Lok und Eigenschaft', () => {
    const changed = applyEventChange(session(), {
      removeId: 'L',
      add: { vehicle: vehicle('L2', 'locomotive', 100), locationId: 'G1', index: 0 },
      trait: { id: 'trait-11', name: 'Schwacher Motor', type: 'Negativ', originalText: '' },
    });
    expect(changed.setup.locomotives).toEqual([{ vehicleId: 'L2', traitId: 'trait-11' }]);
    expect(changed.traits.map((t) => t.id)).toEqual(['trait-11']);
  });
});

describe('Modi', () => {
  it('abwechselnd: Spieler am Zug wechselt nach erledigten Aufträgen', () => {
    expect(currentPlayer('solo', ['A', 'B'], 1)).toBeNull();
    expect(currentPlayer('cooperative', ['A', 'B'], 1)).toBeNull();
    expect(currentPlayer('alternating', ['A', 'B', 'C'], 0)).toBe('A');
    expect(currentPlayer('alternating', ['A', 'B', 'C'], 4)).toBe('B');
  });

  it('Szenario endet mit dem letzten Schritt', () => {
    const offer = {} as never;
    const s = session({
      mode: 'scenario',
      scenario: { scenarioId: 'x', name: 'X', steps: [{ text: 'a', offer }], progress: 0 },
    });
    expect(sessionEndStatus(s, 0, 0)).toEqual({
      reached: false,
      progress: '0 von 1 Szenarioaufträgen',
    });
    expect(
      sessionEndStatus({ ...s, scenario: { ...s.scenario!, progress: 1 } }, 0, 0).reached,
    ).toBe(true);
  });
});
