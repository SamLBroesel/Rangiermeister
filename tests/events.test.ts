import { describe, expect, it } from 'vitest';
import {
  activeConditions,
  applyEventChange,
  defaultEventSettings,
  drawEvent,
  eventDue,
  eventRoll,
  normalizeEventSettings,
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
    settings: { locomotiveCount: 1, wagonCount: 2, dieRoll: null },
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
  it('aus; zu Beginn und nach jedem Auftrag mit Wahrscheinlichkeit; nie bei offenem Vorschlag', () => {
    expect(eventDue(undefined, [], 0, 's')).toBe(false);
    const always = { ...defaultEventSettings, enabled: true, chance: 100 };
    expect(eventDue(always, [], 0, 's')).toBe(true);
    expect(eventDue({ ...always, atStart: false }, [], 0, 's')).toBe(false);
    expect(eventDue(always, [event({})], 0, 's')).toBe(false);
    expect(eventDue(always, [], 1, 's')).toBe(true);
    expect(eventDue({ ...always, afterOrders: false }, [], 1, 's')).toBe(false);
    expect(eventDue(always, [event({ atCompleted: 2 })], 2, 's')).toBe(false);
    expect(eventDue(always, [event({ status: 'proposed', atCompleted: 0 })], 4, 's')).toBe(false);
    expect(eventDue({ ...always, chance: 0 }, [], 3, 's')).toBe(false);
    expect(eventDue({ ...always, enabled: false }, [], 3, 's')).toBe(false);
  });

  it('der Wurf ist je Betriebstag und Stand fest und trifft die Wahrscheinlichkeit', () => {
    const quarter = { ...defaultEventSettings, enabled: true, chance: 25 };
    expect(eventDue(quarter, [], 5, 'abc')).toBe(eventDue(quarter, [], 5, 'abc'));
    expect(eventRoll('abc', 5)).toBe(eventRoll('abc', 5));
    let hits = 0;
    for (let i = 0; i < 2000; i++) if (eventDue(quarter, [], 1 + i, `s-${i % 7}`)) hits += 1;
    expect(hits / 2000).toBeGreaterThan(0.2);
    expect(hits / 2000).toBeLessThan(0.3);
  });

  it('alte Einstellungen werden umgerechnet', () => {
    const base = { enabled: true, kinds: ['sound' as const], durationOrders: 3 };
    expect(normalizeEventSettings({ ...base, trigger: { kind: 'start' } })).toMatchObject({
      chance: 100,
      atStart: true,
      afterOrders: false,
    });
    expect(
      normalizeEventSettings({ ...base, trigger: { kind: 'afterOrders', count: 2 } }),
    ).toMatchObject({ chance: 50, atStart: false, afterOrders: true, durationOrders: 3 });
    expect(normalizeEventSettings({ ...base, trigger: { kind: 'manual' } })).toMatchObject({
      chance: 0,
      atStart: false,
      afterOrders: false,
    });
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
