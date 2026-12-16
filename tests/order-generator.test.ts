import { describe, expect, it } from 'vitest';
import type { Placement, SessionVehicle } from '../src/domain/session/session';
import { buildNetwork } from '../src/domain/shunting/network';
import { goalSatisfied } from '../src/domain/shunting/goal';
import { difficultyOf } from '../src/domain/shunting/order';
import { createModel, stateFromPlacements } from '../src/domain/shunting/state';
import { generateOrders, type OrderInput } from '../src/generator/orders';
import { orderText } from '../src/generator/orderText';
import { replay } from '../src/solver/replay';
import { vehicle } from './fixtures/setupLayout';
import { shuntingLayout, system } from './fixtures/shuntingLayout';

function typed(id: string, vehicleType: string): SessionVehicle {
  return { ...vehicle(id, 'wagon', 100), name: `Wagen ${id}`, vehicleType };
}

const vehicles: SessionVehicle[] = [
  vehicle('L', 'locomotive', 110),
  // Lange Lok: zieht höchstens einen Wagen durchs Ausziehgleis (260 + 2 × 100 > 454 mm).
  vehicle('LL', 'locomotive', 260),
  typed('W1', 'Kesselwagen'),
  typed('W2', 'Kesselwagen'),
  typed('W3', 'Rungenwagen'),
];

const placements: Placement[] = [
  { vehicleId: 'L', locationId: 'G1', slotId: 'G1-0', offsetMm: 0 },
  { vehicleId: 'W1', locationId: 'G1', slotId: 'G1-110', offsetMm: 110 },
  { vehicleId: 'W2', locationId: 'G1', slotId: 'G1-220', offsetMm: 220 },
  { vehicleId: 'W3', locationId: 'G2', slotId: 'G2-0', offsetMm: 0 },
];

// Die lange Lok steht in Gleis 2 hinter W3 (Gleise mit 3 Geraden: 642 mm Nutzlänge).
const placementsWithLongLoco: Placement[] = [
  ...placements,
  { vehicleId: 'LL', locationId: 'G2', slotId: 'G2-loco', offsetMm: 110 },
];

function input(overrides: Partial<OrderInput> = {}): OrderInput {
  const { content } = shuntingLayout();
  return {
    content,
    system,
    vehicles,
    locomotives: [{ vehicleId: 'L', traitId: 't1' }],
    placements,
    stateRevision: 1,
    seed: 42,
    count: 6,
    difficulties: [],
    budget: { maxNodes: 20_000, timeMs: 60_000, breadthShare: 1 },
    totalTimeMs: 120_000,
    ...overrides,
  };
}

describe('Auftragsgenerator', () => {
  it('bietet nur gelöste, unabhängig geprüfte und noch nicht erfüllte Aufträge an', () => {
    const data = input();
    const result = generateOrders(data);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.offers.length).toBe(6);
    const network = buildNetwork(data.content, system);
    const model = createModel(network, vehicles);
    const start = stateFromPlacements(model, placements);
    for (const offer of result.offers) {
      expect(goalSatisfied(model, start, offer.goal)).toBe(false);
      const checked = replay(data.content, system, model, start, offer.solution.moves, offer.goal);
      expect(checked.ok).toBe(true);
      expect(offer.difficulty).toBe(difficultyOf(offer.solution.moves.length));
      expect(offer.eligibleLocoIds).toContain(offer.solution.locoId);
      expect(offer.sourceRevision).toBe(1);
      expect(offer.text.length).toBeGreaterThan(20);
    }
    // Abwechslung: mehrere Familien unter den Angeboten.
    expect(new Set(result.offers.map((offer) => offer.family)).size).toBeGreaterThanOrEqual(3);
  });

  it('ist deterministisch je Seed', () => {
    const first = generateOrders(input());
    const second = generateOrders(input());
    const other = generateOrders(input({ seed: 7 }));
    if (first.status !== 'ok' || second.status !== 'ok' || other.status !== 'ok') throw new Error();
    const view = (offers: typeof first.offers) =>
      offers.map((offer) => [offer.text, offer.solution.moves.length]);
    expect(view(second.offers)).toEqual(view(first.offers));
    expect(view(other.offers)).not.toEqual(view(first.offers));
  });

  it('filtert nach Schwierigkeit und zeigt transparent weniger, statt aufzufüllen', () => {
    const result = generateOrders(input({ count: 200, difficulties: ['medium', 'hard'] }));
    if (result.status !== 'ok') throw new Error();
    expect(result.offers.length).toBeLessThan(200);
    expect(result.offers.length).toBeGreaterThan(0);
    for (const offer of result.offers) expect(offer.difficulty).not.toBe('easy');
    expect(result.stats.filtered).toBeGreaterThan(0);
    expect(result.stats.solved).toBe(result.offers.length + result.stats.filtered);
  });

  it('ermittelt geeignete Loks je Auftrag', () => {
    const result = generateOrders(
      input({
        count: 40,
        locomotives: [
          { vehicleId: 'L', traitId: 't1' },
          { vehicleId: 'LL', traitId: 't2' },
        ],
        placements: placementsWithLongLoco,
        content: shuntingLayout(2, 3).content,
      }),
    );
    if (result.status !== 'ok') throw new Error();
    // Die lange Lok kann keinen Wagen durchs Ausziehgleis ziehen: Aufträge mit Wagen aus Gleis 1
    // sind nur mit der kurzen Lok lösbar.
    const fromTrack1 = result.offers.filter((offer) => offer.sourceLocationIds.includes('G1'));
    expect(fromTrack1.length).toBeGreaterThan(0);
    for (const offer of fromTrack1) expect(offer.eligibleLocoIds).toEqual(['L']);
  });

  it('verweigert Anlagen mit nicht verifizierter Geometrie', () => {
    const data = input();
    const content = {
      ...data.content,
      pieces: data.content.pieces.map((piece, index) =>
        index === 0 ? { ...piece, derivedPorts: { ports: [], source: 'Test' } } : piece,
      ),
    };
    expect(generateOrders({ ...data, content }).status).toBe('invalid');
  });

  it('bricht nach dem Gesamtbudget ab und meldet das', () => {
    let tick = 0;
    const result = generateOrders(input({ count: 200, totalTimeMs: 5, now: () => (tick += 1) }));
    if (result.status !== 'ok') throw new Error();
    expect(result.timedOut).toBe(true);
  });
});

describe('Auftragstexte', () => {
  const names = { location: (id: string) => `Gleis ${id}`, wagon: (id: string) => `Wagen ${id}` };

  it('benennt Positionen ab der Zufahrt eindeutig, ohne „mittlere“', () => {
    const single = (index: number, count: number) =>
      orderText(
        { family: 'single', source: 'A', index, count, wagon: 'X', target: 'B', side: 'front' },
        names,
      );
    expect(single(0, 3)).toBe(
      'Bringe den vordersten Wagen aus „Gleis A“ (Wagen X) an die vorderste Position in „Gleis B“.',
    );
    expect(single(2, 3)).toContain('den hintersten Wagen');
    expect(single(1, 3)).toContain('den 2. Wagen von vorn');
    expect(single(0, 1)).toContain('den einzigen Wagen');
  });

  it('erzeugt für jede Familie einen Text', () => {
    expect(
      orderText(
        {
          family: 'group',
          source: 'A',
          side: 'front',
          wagons: ['X', 'Y'],
          target: 'B',
          targetSide: 'back',
        },
        names,
      ),
    ).toBe(
      'Bringe die beiden vordersten Wagen aus „Gleis A“ (Wagen X und Wagen Y) in unveränderter Reihenfolge an die hintersten Positionen in „Gleis B“.',
    );
    expect(
      orderText(
        {
          family: 'swap',
          first: 'A',
          second: 'B',
          side: 'back',
          firstWagon: 'X',
          secondWagon: 'Y',
        },
        names,
      ),
    ).toContain('hintersten Wagen von „Gleis A“');
    expect(orderText({ family: 'reverse', location: 'A', wagons: ['X', 'Y', 'Z'] }, names)).toBe(
      'Kehre die Reihenfolge der 3 Wagen in „Gleis A“ um.',
    );
    expect(orderText({ family: 'clear', location: 'A', wagons: ['X'] }, names)).toContain(
      'Wagen X',
    );
    expect(
      orderText(
        {
          family: 'collect',
          target: 'C',
          items: [
            { wagon: 'X', source: 'A' },
            { wagon: 'Y', source: 'B' },
          ],
        },
        names,
      ),
    ).toContain('Reihenfolge ist beliebig');
    expect(orderText({ family: 'train', target: 'C', wagons: ['X', 'Y', 'Z'] }, names)).toContain(
      'Wagen X, Wagen Y und Wagen Z',
    );
    expect(
      orderText(
        { family: 'type', target: 'C', vehicleType: 'Kesselwagen', wagons: ['X', 'Y'] },
        names,
      ),
    ).toContain('Bauart „Kesselwagen“');
  });
});

describe('Auftragsgenerator mit Ereignissen', () => {
  const twoLocos = {
    vehicles,
    placements: placementsWithLongLoco,
    content: shuntingLayout(2, 3).content,
    locomotives: [
      { vehicleId: 'L', traitId: 't1' },
      { vehicleId: 'LL', traitId: 't2' },
    ],
  };

  it('ausgesetzte Loks fahren nicht und stehen mit Grund unter den ungeeigneten', () => {
    const result = generateOrders(
      input({
        ...twoLocos,
        eventRules: {
          excludedLocos: [{ locoId: 'LL', reason: 'Ereignis „Überhitzung“: Diese Lok setzt aus.' }],
          singleWagons: false,
          suspendedTraitLocoIds: [],
        },
      }),
    );
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.offers.length).toBeGreaterThan(0);
    for (const offer of result.offers) {
      expect(offer.eligibleLocoIds).toEqual(['L']);
      expect(offer.ineligible).toContainEqual({
        locoId: 'LL',
        reason: 'Ereignis „Überhitzung“: Diese Lok setzt aus.',
      });
    }
    const none = generateOrders(
      input({
        eventRules: {
          excludedLocos: [{ locoId: 'L', reason: 'x' }],
          singleWagons: false,
          suspendedTraitLocoIds: [],
        },
      }),
    );
    expect(none.status).toBe('invalid');
  });

  it('Einzelgänger: jede Fahrt der Musterlösung bewegt höchstens einen Wagen', () => {
    const data = input({
      eventRules: { excludedLocos: [], singleWagons: true, suspendedTraitLocoIds: [] },
    });
    const result = generateOrders(data);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.offers.length).toBeGreaterThan(0);
    const model = createModel(buildNetwork(data.content, system), vehicles);
    const start = stateFromPlacements(model, placements);
    const single = {
      initial: '',
      next: (tag: string, context: { wagons: readonly string[] }) =>
        context.wagons.length <= 1 ? tag : null,
    };
    for (const offer of result.offers) {
      const moves = offer.solution.moves;
      expect(replay(data.content, system, model, start, moves, offer.goal, single).ok).toBe(true);
    }
  });

  it('Frisch gewartet: ruhende Eigenschaft schränkt die Lok nicht ein', () => {
    // trait-14: Wagen aus mehr als einem Gleis machen die Lok ungeeignet.
    const base = { ...twoLocos, locomotives: [{ vehicleId: 'L', traitId: 'trait-14' }] };
    // Gesperrte Aufträge werden nicht angeboten: gezählt werden Angebote mit Wagen aus zwei Gleisen.
    const multiOrigin = (suspended: string[]) => {
      const result = generateOrders(
        input({
          ...base,
          count: 20,
          eventRules: { excludedLocos: [], singleWagons: false, suspendedTraitLocoIds: suspended },
        }),
      );
      if (result.status !== 'ok') return -1;
      return result.offers.filter((offer) => offer.sourceLocationIds.length > 1).length;
    };
    expect(multiOrigin([])).toBe(0);
    expect(multiOrigin(['L'])).toBeGreaterThan(0);
  });
});
