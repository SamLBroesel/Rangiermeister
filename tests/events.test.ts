import { describe, expect, it } from 'vitest';
import {
  activeConditions,
  applyEventChange,
  availableLocoIds,
  eventOrderRules,
  eventOrderRulesKey,
  needsRealChange,
  defaultEventSettings,
  drawEvent,
  eventDue,
  eventRoll,
  defaultEventFrequencies,
  eventKinds,
  normalizeEventFrequencies,
  normalizeEventSettings,
  wagonLimit,
  weightedKinds,
  type DrawableEventKind,
  type EventFrequencies,
  type SessionEvent,
} from '../src/domain/session/events';
import { currentPlayer, sessionEndStatus } from '../src/domain/session/gameState';
import type { Placement, Session, SessionVehicle } from '../src/domain/session/session';
import { createRng } from '../src/domain/random';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, locationSequence, stateFromPlacements } from '../src/domain/shunting/state';
import { updateLocation } from '../src/domain/track/locations';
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
const only = (kinds: DrawableEventKind[]): EventFrequencies =>
  Object.fromEntries(
    eventKinds.map((k) => [k, kinds.includes(k) ? 'normal' : 'off']),
  ) as EventFrequencies;
const draw = (kinds: DrawableEventKind[], fleet: SessionVehicle[] = [], s = session()) =>
  drawEvent({
    session: s,
    model: model(s),
    fleet,
    traits: [
      { id: 'trait-01', name: 'Flexible Kupplung', type: 'Positiv', originalText: '' },
      { id: 'trait-11', name: 'Schwacher Motor', type: 'Negativ', originalText: '' },
    ],
    completed: 2,
    frequencies: only(kinds),
    system,
    rng: createRng(7),
    id: 'e',
    now: 'jetzt',
  });

const input = (s = session()) => ({
  session: s,
  model: model(s),
  fleet: [],
  traits: [],
  completed: 2,
  frequencies: defaultEventFrequencies,
  system,
  rng: createRng(7),
  id: 'e',
  now: 'jetzt',
});
const withTransfer = (s: Session): Session => ({
  ...s,
  layout: updateLocation(s.layout, 'G2', { transferTrack: true }),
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
    const base = { enabled: true };
    expect(normalizeEventSettings({ ...base, trigger: { kind: 'start' } })).toMatchObject({
      chance: 100,
      atStart: true,
      afterOrders: false,
    });
    expect(
      normalizeEventSettings({ ...base, trigger: { kind: 'afterOrders', count: 2 } }),
    ).toMatchObject({ chance: 50, atStart: false, afterOrders: true });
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
    expect(draw(['sound'])?.text).toBe('Lärmbelästigung: Der Lok-Sound wird eingeschaltet.');
  });

  it('Bedingungen gelten zufällig 1–3 Aufträge', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed < 60; seed++) {
      const event = drawEvent({
        ...input(),
        rng: createRng(seed),
        frequencies: only(['nightShift']),
      });
      seen.add((event?.untilCompleted ?? 0) - 2);
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('Ankunft nur auf Übergabegleisen, ans zufahrtferne Ende, höchstens 80 % der Positionen', () => {
    const fleet = [vehicle('A', 'wagon', 100)];
    expect(draw(['arrival'], fleet)).toBeNull();
    const s = withTransfer(session());
    const event = draw(['arrival'], fleet, s);
    expect(event?.change?.add).toMatchObject({ locationId: 'G2', index: 1 });
    expect(event?.text).toBe(
      'Ankunft: Der Wagen A kommt auf „Gleis 2“ an das zufahrtferne Ende. Erst bestätigen, wenn der Wagen real aufgestellt ist.',
    );
    const limit = wagonLimit(s, system);
    const full = Array.from({ length: limit - 1 }, (_, i) => vehicle(`X${i}`, 'wagon', 100));
    expect(limit).toBeGreaterThan(2);
    expect(draw(['arrival'], fleet, { ...s, vehicles: [...s.vehicles, ...full] })).toBeNull();
  });

  it('Abholung nur vom Übergabegleis, zufahrtferner Wagen, mindestens 4 Wagen bleiben', () => {
    const many = [loco, ...['W1', 'W2', 'W3', 'W4', 'W5'].map((id) => vehicle(id, 'wagon', 100))];
    const at = (id: string, locationId: string, offsetMm: number): Placement => ({
      vehicleId: id,
      locationId,
      slotId: '',
      offsetMm,
    });
    const spots = [
      at('L', 'G1', 0),
      at('W1', 'G1', 110),
      at('W5', 'G1', 210),
      at('W2', 'G2', 0),
      at('W3', 'G2', 100),
      at('W4', 'G2', 200),
    ];
    const s = session({ vehicles: many, placements: spots });
    expect(draw(['pickup'], [], s)).toBeNull();
    const event = draw(['pickup'], [], withTransfer(s));
    expect(event?.change?.removeId).toBe('W4');
    expect(event?.text).toBe(
      'Abholung: Der Wagen W4 wird von „Gleis 2“ abgeholt. Erst bestätigen, wenn der Wagen real von der Anlage genommen ist.',
    );
    const four = withTransfer(
      session({
        vehicles: many.filter((v) => v.id !== 'W5'),
        placements: spots.filter((p) => p.vehicleId !== 'W5'),
      }),
    );
    expect(draw(['pickup'], [], four)).toBeNull();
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
    expect(event?.text).toBe(
      'Lokwechsel: L im „Gleis 1“ wird durch L2 ersetzt; neue Eigenschaft „Schwacher Motor“. Erst bestätigen, wenn die Lok real getauscht ist.',
    );
  });

  it('Lokwechsel beachtet die Schalter Bonus/Malus', () => {
    const base = session();
    const noMalus = { ...base, settings: { ...base.settings, malusTraits: false } };
    const event = draw(['locoChange'], [vehicle('L2', 'locomotive', 100)], noMalus);
    expect(event?.change?.add?.vehicle.id).toBe('L2');
    expect(event?.change?.trait).toBeUndefined();
    expect(event?.text).toMatch(/ersetzt\. Erst bestätigen/);
  });

  it('Lokwechsel zieht keine unter Einstellungen ausgeschaltete Eigenschaft', () => {
    const s0 = session();
    const event = drawEvent({
      ...input(s0),
      fleet: [vehicle('L2', 'locomotive', 100)],
      traits: [
        { id: 'trait-01', name: 'Flexible Kupplung', type: 'Positiv', originalText: '' },
        { id: 'trait-11', name: 'Schwacher Motor', type: 'Negativ', originalText: '' },
      ],
      frequencies: only(['locoChange']),
      traitFrequencies: { 'trait-11': 'off' },
    });
    expect(event?.change?.add?.vehicle.id).toBe('L2');
    expect(event?.change?.trait).toBeUndefined();
  });

  it('Häufigkeit: häufig etwa viermal so oft zuerst wie selten, aus nie', () => {
    const frequencies: EventFrequencies = {
      ...only([]),
      nightShift: 'often',
      steam: 'rare',
    };
    const rng = createRng(3);
    let often = 0;
    for (let i = 0; i < 4000; i++) {
      const order = weightedKinds(rng, frequencies);
      expect(order).toHaveLength(2);
      if (order[0] === 'nightShift') often += 1;
    }
    expect(often / 4000).toBeGreaterThan(0.75);
    expect(often / 4000).toBeLessThan(0.85);
  });

  it('gespeicherte Häufigkeiten: Unbekanntes fällt auf die Vorgabe zurück', () => {
    expect(normalizeEventFrequencies(undefined)).toEqual(defaultEventFrequencies);
    expect(normalizeEventFrequencies({ steam: 'often', sound: 'quatsch' })).toEqual({
      ...defaultEventFrequencies,
      steam: 'often',
    });
    expect(defaultEventFrequencies).toMatchObject({
      locoChange: 'rare',
      nightShift: 'often',
      sound: 'often',
      steam: 'rare',
    });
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

describe('Ereignisse der Erweiterung vom 16.12.2026', () => {
  const loco2: SessionVehicle = { ...vehicle('L2', 'locomotive', 110), sound: false };
  const twoLocos = (patch: Partial<Session> = {}): Session => {
    const extra: Placement = { vehicleId: 'L2', locationId: 'G2', slotId: '', offsetMm: 100 };
    const base = session();
    return session({
      vehicles: [...base.vehicles, loco2],
      placements: [...base.placements, extra],
      setup: {
        ...base.setup,
        locomotives: [...base.setup.locomotives, { vehicleId: 'L2', traitId: '' }],
      },
      ...patch,
    });
  };
  const drawWith = (
    kinds: DrawableEventKind[],
    s: Session,
    extra: { lastLocoId?: string | null; canReach?: () => boolean; fleet?: SessionVehicle[] } = {},
  ) =>
    drawEvent({
      session: s,
      model: model(s),
      fleet: extra.fleet ?? [],
      traits: [
        { id: 'trait-01', name: 'Flexible Kupplung', type: 'Positiv', originalText: '' },
        { id: 'trait-11', name: 'Schwacher Motor', type: 'Negativ', originalText: '' },
      ],
      completed: 2,
      frequencies: only(kinds),
      system,
      rng: createRng(7),
      id: 'e',
      now: 'jetzt',
      ...(extra.lastLocoId !== undefined ? { lastLocoId: extra.lastLocoId } : {}),
      ...(extra.canReach ? { canReach: extra.canReach } : {}),
    });
  const withShed = (s: Session): Session => ({
    ...s,
    layout: updateLocation(s.layout, 'G2', { purpose: 'engineShed' }),
  });
  const active = (event: SessionEvent): SessionEvent => ({ ...event, status: 'active' });

  it('Überhitzung und Betriebsstörung: Lok des letzten Auftrags setzt einen Auftrag aus', () => {
    for (const kind of ['overheating', 'disruption'] as const) {
      const event = drawWith([kind], twoLocos(), { lastLocoId: 'L' });
      expect(event?.kind).toBe(kind);
      expect(event?.effect).toEqual({ excludedLocoIds: ['L'] });
      expect(event?.untilCompleted).toBe(3);
      // Ohne letzte Lok oder ohne zweite Lok nicht anwendbar.
      expect(drawWith([kind], twoLocos(), { lastLocoId: null })).toBeNull();
      expect(drawWith([kind], session(), { lastLocoId: 'L' })).toBeNull();
    }
  });

  it('Inspektion: Lok fährt in den Lokschuppen und fährt dann den nächsten Auftrag', () => {
    const s = withShed(twoLocos());
    const event = drawWith(['inspection'], s, { lastLocoId: 'L' });
    expect(event?.change?.move).toEqual({ vehicleId: 'L', locationId: 'G2' });
    expect(event?.effect).toEqual({ onlyLocoIds: ['L'] });
    expect(event?.untilCompleted).toBe(3);
    expect(event?.text).toContain('Erst bestätigen');
    if (!event?.change) return;
    const changed = applyEventChange(s, event.change);
    const sequence = locationSequence(
      model(changed),
      stateFromPlacements(model(changed), changed.placements),
      'G2',
    );
    expect(sequence[0]).toBe('L');
    // Ohne Lokschuppen oder nicht erreichbar: nicht anwendbar.
    expect(drawWith(['inspection'], twoLocos(), { lastLocoId: 'L' })).toBeNull();
    expect(drawWith(['inspection'], s, { lastLocoId: 'L', canReach: () => false })).toBeNull();
  });

  it('Lokschaden: Lok in den Lokschuppen, fällt 1–3 Aufträge aus', () => {
    const event = drawWith(['locoDamage'], withShed(twoLocos()), { lastLocoId: 'L' });
    expect(event?.change?.move?.vehicleId).toBe('L');
    expect(event?.effect).toEqual({ excludedLocoIds: ['L'] });
    expect(event?.untilCompleted).toBeGreaterThanOrEqual(3);
    expect(event?.untilCompleted).toBeLessThanOrEqual(5);
  });

  it('fasst die Vorgaben aktiver Ereignisse für den Generator zusammen', () => {
    const s = twoLocos({
      traits: [{ id: 'trait-11', name: 'Schwacher Motor', type: 'Negativ', originalText: '' }],
    });
    const withMalus: Session = {
      ...s,
      setup: {
        ...s.setup,
        locomotives: [
          { vehicleId: 'L', traitId: 'trait-11' },
          { vehicleId: 'L2', traitId: '' },
        ],
      },
    };
    const base = { atCompleted: 2, proposedAt: '', text: '', untilCompleted: 3 };
    const events: SessionEvent[] = [
      {
        ...base,
        id: 'a',
        kind: 'overheating',
        status: 'active',
        effect: { excludedLocoIds: ['L2'] },
      },
      { ...base, id: 'b', kind: 'singleWagons', status: 'active', effect: { singleWagons: true } },
      { ...base, id: 'c', kind: 'serviced', status: 'active', effect: { suspendMalus: true } },
      // Vorgeschlagen, aber nicht bestätigt: wirkt nicht.
      { ...base, id: 'd', kind: 'vintage', status: 'proposed', effect: { onlyLocoIds: ['L2'] } },
    ];
    const rules = eventOrderRules(withMalus, events, 2);
    expect(rules.excludedLocos.map((entry) => entry.locoId)).toEqual(['L2']);
    expect(rules.excludedLocos[0]?.reason).toContain('Überhitzung');
    expect(rules.singleWagons).toBe(true);
    expect(rules.suspendedTraitLocoIds).toEqual(['L']);
    expect(eventOrderRulesKey(rules)).not.toBe('');
    // Nach dem nächsten Auftrag gilt nichts mehr.
    const later = eventOrderRules(withMalus, events, 3);
    expect(later.excludedLocos).toEqual([]);
    expect(eventOrderRulesKey(later)).toBe('');
    // Nur-Vorgabe schließt alle anderen Loks aus.
    const only = eventOrderRules(withMalus, [active(events[3]!)], 2);
    expect(only.excludedLocos.map((entry) => entry.locoId)).toEqual(['L']);
    expect(availableLocoIds(withMalus, [active(events[3]!)], 2)).toEqual(['L2']);
  });

  it('Lokvorgaben, die keine Lok übrig ließen, werden nicht gezogen', () => {
    const s = twoLocos();
    const base = { atCompleted: 2, proposedAt: '', text: '', untilCompleted: 4 };
    const blocked = twoLocos({
      events: [
        {
          ...base,
          id: 'a',
          kind: 'locoDamage',
          status: 'active',
          effect: { excludedLocoIds: ['L2'] },
        },
      ],
    });
    expect(drawWith(['overheating'], s, { lastLocoId: 'L' })).not.toBeNull();
    expect(drawWith(['overheating'], blocked, { lastLocoId: 'L' })).toBeNull();
  });

  it('Generalüberholung: alle Loks erhalten neu gezogene Eigenschaften', () => {
    const s = twoLocos();
    const event = drawWith(['overhaul'], s);
    const overhaul = event?.change?.overhaul;
    expect(overhaul?.locomotives.map((entry) => entry.vehicleId)).toEqual(['L', 'L2']);
    expect(event && needsRealChange(event)).toBe(false);
    if (!event?.change || !overhaul) return;
    const changed = applyEventChange(s, event.change);
    expect(changed.setup.locomotives).toEqual(overhaul.locomotives);
    for (const entry of changed.setup.locomotives) {
      if (entry.traitId) expect(changed.traits.some((t) => t.id === entry.traitId)).toBe(true);
    }
    // Ohne eingeschaltete Eigenschaften nicht anwendbar.
    const none = twoLocos({ settings: { ...s.settings, bonusTraits: false, malusTraits: false } });
    expect(drawWith(['overhaul'], none)).toBeNull();
  });

  it('Oldtimer-Treffen und Modernisierung nach Baujahr', () => {
    const dated = twoLocos({
      vehicles: [
        { ...loco, buildYear: 1958 },
        vehicle('W1', 'wagon', 100),
        vehicle('W2', 'wagon', 100),
        { ...loco2, buildYear: 2004 },
      ],
    });
    expect(drawWith(['vintage'], dated)?.effect).toEqual({ onlyLocoIds: ['L'] });
    expect(drawWith(['modern'], dated)?.effect).toEqual({ onlyLocoIds: ['L2'] });
    expect(drawWith(['vintage'], dated)?.text).toContain('1958');
    // Baujahr aus dem Fuhrpark, wenn der Betriebstag es noch nicht kennt.
    const fleet = [
      { ...loco, buildYear: 1970 },
      { ...loco2, buildYear: 1990 },
    ];
    expect(drawWith(['modern'], twoLocos(), { fleet })?.effect).toEqual({ onlyLocoIds: ['L2'] });
    // Ohne zwei bekannte, verschiedene Baujahre nicht anwendbar.
    expect(drawWith(['vintage'], twoLocos())).toBeNull();
  });

  it('Nachtruhe nicht während Lärmbelästigung; geltende Bedingungen nicht doppelt', () => {
    const base = { atCompleted: 2, proposedAt: '', text: '', untilCompleted: 4 };
    const noisy = session({ events: [{ ...base, id: 'a', kind: 'sound', status: 'active' }] });
    expect(drawWith(['quietNight'], session())?.untilCompleted).toBe(3);
    expect(drawWith(['quietNight'], noisy)).toBeNull();
    const quiet = session({ events: [{ ...base, id: 'a', kind: 'quietNight', status: 'active' }] });
    expect(drawWith(['sound'], quiet)).toBeNull();
    expect(drawWith(['quietNight'], quiet)).toBeNull();
  });

  it('Handarbeit nur mit fernbedienbarer Kupplung; Hinweise gelten für den nächsten Auftrag', () => {
    expect(drawWith(['manualUncoupling'], session())).toBeNull();
    const digital = session({
      vehicles: [
        loco,
        { ...vehicle('W1', 'wagon', 100), coupling: 'digital' },
        vehicle('W2', 'wagon', 100),
      ],
    });
    expect(drawWith(['manualUncoupling'], digital)?.untilCompleted).toBe(3);
    // Seit 18.12.2026 zählt der Schalter „Digitalkupplung“, nicht die Kupplungsart.
    const switched = session({
      vehicles: [loco, { ...vehicle('W1', 'wagon', 100), digitalCoupling: true }],
    });
    expect(drawWith(['manualUncoupling'], switched)).not.toBeNull();
    const notSwitched = session({
      vehicles: [
        loco,
        { ...vehicle('W1', 'wagon', 100), coupling: 'digital', digitalCoupling: false },
      ],
    });
    expect(drawWith(['manualUncoupling'], notSwitched)).toBeNull();
    for (const kind of ['crawl', 'tidy', 'handSwap', 'singleWagons'] as const) {
      expect(drawWith([kind], session())?.untilCompleted).toBe(3);
    }
    const signal = drawWith(['warningSignal'], session());
    expect(signal?.untilCompleted).toBeGreaterThanOrEqual(3);
  });
});
