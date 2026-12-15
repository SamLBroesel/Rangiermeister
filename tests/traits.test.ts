import { describe, expect, it } from 'vitest';
import type { Placement, SessionLocomotive, SessionVehicle } from '../src/domain/session/session';
import { buildNetwork } from '../src/domain/shunting/network';
import type { Goal } from '../src/domain/shunting/goal';
import { createModel, stateFromPlacements } from '../src/domain/shunting/state';
import { setLocationPurpose } from '../src/domain/track/locations';
import type { LayoutContent } from '../src/domain/track/layout';
import {
  allTraitRules,
  locoRules,
  locoUsage,
  traitEnvironment,
  traitRule,
} from '../src/domain/traits/traitRules';
import { traitLibrary } from '../src/library/traits';
import { generateOrders, type OrderContextInput } from '../src/generator/orders';
import { traitVariants } from '../src/generator/variants';
import { replay } from '../src/solver/replay';
import { solve } from '../src/solver/solver';
import { vehicle } from './fixtures/setupLayout';
import { shuntingLayout, system } from './fixtures/shuntingLayout';

const vehicles: SessionVehicle[] = [
  vehicle('L', 'locomotive', 110),
  vehicle('W1', 'wagon', 100),
  vehicle('W2', 'wagon', 100),
  vehicle('W3', 'wagon', 100),
];

const placements: Placement[] = [
  { vehicleId: 'L', locationId: 'G1', slotId: 'G1-0', offsetMm: 0 },
  { vehicleId: 'W1', locationId: 'G1', slotId: 'G1-110', offsetMm: 110 },
  { vehicleId: 'W2', locationId: 'G1', slotId: 'G1-220', offsetMm: 220 },
  { vehicleId: 'W3', locationId: 'G2', slotId: 'G2-0', offsetMm: 0 },
];

function world(content: LayoutContent = shuntingLayout().content) {
  const network = buildNetwork(content, system);
  const model = createModel(network, vehicles);
  const state = stateFromPlacements(model, placements);
  const env = traitEnvironment(network, content.locations);
  return { content, network, model, state, env };
}

const noFacts = { wagonIds: [], positions: [] };
const unused = { completed: 0, resting: false };

function solveWith(traitId: string, goal: Goal, content?: LayoutContent) {
  const { model, state, env, content: layout } = world(content);
  const rules = locoRules(traitId, 'L', env, noFacts, unused);
  const fullGoal: Goal = rules.extraGoal
    ? { conditions: [...goal.conditions, rules.extraGoal] }
    : goal;
  const result = solve(model, state, fullGoal, ['L'], undefined, undefined, rules.moveRule);
  return { result, model, state, layout, rules, fullGoal };
}

describe('Regelwerk', () => {
  it('kennt alle 18 Eigenschaften der Bibliothek', () => {
    expect(allTraitRules).toHaveLength(18);
    for (const trait of traitLibrary) expect(traitRule(trait.id)).toBeDefined();
  });

  it('Schwacher Motor: nie mehr als zwei Wagen je Fahrt; Replay prüft die Regel', () => {
    const goal: Goal = { conditions: [{ kind: 'exact', locationId: 'G1', wagonIds: [] }] };
    const { result, model, state, layout, rules } = solveWith('trait-11', goal);
    expect(result.status).toBe('SOLVED');
    if (result.status !== 'SOLVED') return;
    expect(replay(layout, system, model, state, result.moves, goal, rules.moveRule).ok).toBe(true);
    // Ohne Eigenschaft gefundene Lösung mit drei Wagen in einer Fahrt wird abgelehnt.
    const free = solve(model, state, goal, ['L']);
    if (free.status !== 'SOLVED') throw new Error('Testvoraussetzung');
    const strong = solve(
      model,
      { segments: [[], ['L', 'W1', 'W2', 'W3'], []] },
      { conditions: [{ kind: 'exact', locationId: 'G1', wagonIds: [] }] },
      ['L'],
    );
    if (strong.status !== 'SOLVED') throw new Error('Testvoraussetzung');
    const checked = replay(
      layout,
      system,
      model,
      { segments: [[], ['L', 'W1', 'W2', 'W3'], []] },
      strong.moves,
      { conditions: [{ kind: 'exact', locationId: 'G1', wagonIds: [] }] },
      rules.moveRule,
    );
    expect(checked.ok).toBe(false);
  });

  it('Schwere Kupplung: keine Fahrt mit genau einem Wagen', () => {
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W1'] }] };
    const { result, model, state, layout, rules } = solveWith('trait-15', goal);
    expect(result.status).toBe('SOLVED');
    if (result.status !== 'SOLVED') return;
    const replayed = replay(layout, system, model, state, result.moves, goal, rules.moveRule);
    expect(replayed.ok).toBe(true);
    // Nur W3 in Gleis 2 und keine zweite Gruppe: W3 allein ist nie beweglich.
    const single = solve(
      model,
      { segments: [[], ['L'], ['W3']] },
      { conditions: [{ kind: 'exact', locationId: 'G2', wagonIds: [] }] },
      ['L'],
      undefined,
      undefined,
      rules.moveRule,
    );
    expect(single.status).toBe('UNSOLVABLE');
  });

  it('Starrer Rangierer und Spezialist filtern Aufträge', () => {
    const middle = { wagonIds: ['W2'], positions: [{ wagonId: 'W2', index: 1, count: 3 }] };
    const front = { wagonIds: ['W1'], positions: [{ wagonId: 'W1', index: 0, count: 3 }] };
    const { env } = world();
    expect(locoRules('trait-13', 'L', env, middle, unused).blocked).toMatch(/mittleren/);
    expect(locoRules('trait-13', 'L', env, front, unused).blocked).toBeNull();
    const two = { wagonIds: ['W1', 'W2'], positions: [] };
    expect(locoRules('trait-18', 'L', env, two, unused).blocked).toMatch(/mehr als einen/);
    expect(locoRules('trait-18', 'L', env, front, unused).blocked).toBeNull();
  });

  it('Spezialist bewegt auch zwischendurch nur den genannten Wagen', () => {
    const { model, state, env, content } = world();
    const facts = { wagonIds: ['W1'], positions: [{ wagonId: 'W1', index: 0, count: 2 }] };
    const rules = locoRules('trait-18', 'L', env, facts, unused);
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W1'] }] };
    const result = solve(model, state, goal, ['L'], undefined, undefined, rules.moveRule);
    expect(result.status).toBe('SOLVED');
    if (result.status !== 'SOLVED') return;
    expect(replay(content, system, model, state, result.moves, goal, rules.moveRule).ok).toBe(true);
    // W2 steht hinter W1 und darf nie mitgenommen werden: W2 nach Gleis 2 ist unlösbar.
    const w2 = { wagonIds: ['W2'], positions: [{ wagonId: 'W2', index: 1, count: 2 }] };
    const blocked = solve(
      model,
      state,
      { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W2'] }] },
      ['L'],
      undefined,
      undefined,
      locoRules('trait-18', 'L', env, w2, unused).moveRule,
    );
    expect(blocked.status).toBe('UNSOLVABLE');
  });

  it('Kurze Reichweite: höchstens ein Anschlussgleis je Auftrag, ohne Markierung nicht anwendbar', () => {
    let content = shuntingLayout().content;
    const swap: Goal = {
      conditions: [
        { kind: 'front', locationId: 'G1', wagonIds: ['W3'] },
        { kind: 'front', locationId: 'G2', wagonIds: ['W1'] },
      ],
    };
    expect(solveWith('trait-14', swap, content).result.status).toBe('SOLVED');
    content = setLocationPurpose(content, 'G1', 'siding');
    content = setLocationPurpose(content, 'G2', 'siding');
    expect(traitRule('trait-14')?.notApplicable?.(world(content).env)).toBeNull();
    expect(solveWith('trait-14', swap, content).result.status).toBe('UNSOLVABLE');
  });

  it('Ölverlust: Lok endet im Lokschuppen; ohne Lokschuppen nicht anwendbar', () => {
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W1'] }] };
    const plain = solveWith('trait-12', goal);
    expect(plain.rules.extraGoal).toBeNull();
    const shed = setLocationPurpose(shuntingLayout().content, 'G2', 'engineShed');
    const withShed = solveWith('trait-12', goal, shed);
    expect(withShed.rules.extraGoal).toEqual({
      kind: 'vehicleIn',
      vehicleId: 'L',
      locationIds: ['G2'],
    });
    expect(withShed.result.status).toBe('SOLVED');
    if (withShed.result.status !== 'SOLVED') return;
    const checked = replay(
      withShed.layout,
      system,
      withShed.model,
      withShed.state,
      withShed.result.moves,
      withShed.fullGoal,
    );
    expect(checked.ok).toBe(true);
  });

  it('zählt Einsätze für Kraftstoff und Rangierpause', () => {
    expect(locoUsage([], 'X')).toEqual({ completed: 0, resting: false });
    expect(locoUsage(['X', 'X'], 'X')).toEqual({ completed: 2, resting: true });
    expect(locoUsage(['X', 'X', 'Y'], 'X')).toEqual({ completed: 2, resting: false });
    expect(locoUsage(['X', 'X', 'Y', 'X'], 'X')).toEqual({ completed: 3, resting: false });
    const { env } = world();
    expect(
      locoRules('trait-16', 'X', env, noFacts, { completed: 2, resting: true }).blocked,
    ).toMatch(/Rangierpause/);
    expect(
      locoRules('trait-17', 'X', env, noFacts, { completed: 3, resting: false }).blocked,
    ).toMatch(/Kraftstoff/);
    expect(
      locoRules('trait-17', 'X', env, noFacts, { completed: 2, resting: false }).blocked,
    ).toBeNull();
  });
});

describe('Generator mit Eigenschaften', () => {
  const two: SessionVehicle[] = [...vehicles, vehicle('L2', 'locomotive', 110)];
  // Beide Loks stehen an der Zufahrt vor ihren Wagen, also richtig herum für Stumpfgleise (sonst
  // könnten sie Wagen nur lokvoran einziehen und endeten eingesperrt). L2 hat zwei Wagen, damit es
  // Mehrwagenaufträge für sie gibt.
  const withSecond: Placement[] = [
    { vehicleId: 'L', locationId: 'G1', slotId: '', offsetMm: 0 },
    { vehicleId: 'W1', locationId: 'G1', slotId: '', offsetMm: 110 },
    { vehicleId: 'L2', locationId: 'G2', slotId: '', offsetMm: 0 },
    { vehicleId: 'W2', locationId: 'G2', slotId: '', offsetMm: 110 },
    { vehicleId: 'W3', locationId: 'G2', slotId: '', offsetMm: 210 },
  ];
  const input = (locomotives: SessionLocomotive[], extra: Partial<OrderContextInput> = {}) => ({
    content: shuntingLayout(2, 3).content,
    system,
    vehicles: two,
    locomotives,
    placements: withSecond,
    stateRevision: 1,
    seed: 5,
    count: 30,
    difficulties: [],
    budget: { maxNodes: 20_000, timeMs: 60_000, breadthShare: 1 },
    totalTimeMs: 120_000,
    ...extra,
  });

  it('nennt nicht geeignete Loks mit Grund und prüft Lösungen je Lok', () => {
    const result = generateOrders(
      input([
        { vehicleId: 'L', traitId: 'trait-18' },
        { vehicleId: 'L2', traitId: 'trait-01' },
      ]),
    );
    if (result.status !== 'ok') throw new Error(result.message);
    const multi = result.offers.filter((offer) => offer.wagonIds.length > 1);
    expect(multi.length).toBeGreaterThan(0);
    for (const offer of multi) {
      expect(offer.eligibleLocoIds).not.toContain('L');
      expect(offer.ineligible.find((entry) => entry.locoId === 'L')?.reason).toMatch(
        /mehr als einen/,
      );
    }
    for (const offer of result.offers) {
      for (const locoId of offer.eligibleLocoIds) {
        expect(offer.solutions[locoId]?.moves.length).toBeGreaterThan(0);
      }
    }
  });

  it('sperrt Loks mit erschöpftem Kraftstoff', () => {
    const result = generateOrders(
      input(
        [
          { vehicleId: 'L', traitId: 'trait-17' },
          { vehicleId: 'L2', traitId: 'trait-01' },
        ],
        {
          completedLocoIds: ['L', 'L', 'L'],
        },
      ),
    );
    if (result.status !== 'ok') throw new Error();
    expect(result.offers.length).toBeGreaterThan(0);
    for (const offer of result.offers) expect(offer.eligibleLocoIds).not.toContain('L');
  });
});

describe('Varianten positiver Eigenschaften', () => {
  const base = {
    content: shuntingLayout().content,
    system,
    vehicles,
    locomotives: [{ vehicleId: 'L', traitId: 'trait-01' }],
    placements,
    stateRevision: 1,
    budget: { maxNodes: 20_000, timeMs: 60_000, breadthShare: 1 },
  };
  const offersOf = () => {
    const result = generateOrders({ ...base, seed: 1, count: 100, difficulties: [] });
    if (result.status !== 'ok') throw new Error();
    return result.offers;
  };

  it('Flexible Kupplung: anderer Wagen aus demselben Gleis, neu gelöst', () => {
    const offer = offersOf().find(
      (entry) => entry.params.family === 'single' && entry.params.source === 'G1',
    );
    if (!offer || offer.params.family !== 'single') throw new Error('Testvoraussetzung');
    const result = traitVariants({
      ...base,
      offer,
      locoId: 'L',
      traitId: 'trait-01',
      option: 'flexibleCoupling',
      seed: 3,
    });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    for (const variant of result.variants) {
      expect(variant.params.family).toBe('single');
      if (variant.params.family !== 'single') continue;
      expect(variant.params.source).toBe('G1');
      expect(variant.params.wagon).not.toBe(offer.params.wagon);
      expect(variant.eligibleLocoIds).toContain('L');
      expect(variant.derivedFrom).toEqual({
        fromOfferId: offer.id,
        traitId: 'trait-01',
        option: 'flexibleCoupling',
      });
    }
  });

  it('Ortskenntnis und Taktiker tauschen Standorte nur, wenn lösbar', () => {
    const offer = offersOf().find((entry) => entry.params.family === 'single');
    if (!offer || offer.params.family !== 'single') throw new Error('Testvoraussetzung');
    for (const option of ['swapSourceTarget', 'assignLocations'] as const) {
      const result = traitVariants({ ...base, offer, locoId: 'L', traitId: 'x', option, seed: 3 });
      if (result.status !== 'ok') continue;
      for (const variant of result.variants) {
        if (variant.params.family !== 'single') throw new Error();
        expect(variant.params.source).toBe(offer.params.target);
        expect(variant.params.target).toBe(offer.params.source);
      }
    }
  });

  it('Umsetzprofi: frei gewählte, andere Reihenfolge beim Umsortieren', () => {
    // Drei Wagen in Gleis 1, Lok in Gleis 2: Umsortieren hat mehrere Zielreihenfolgen.
    const three: Placement[] = [
      { vehicleId: 'W1', locationId: 'G1', slotId: 'G1-0', offsetMm: 0 },
      { vehicleId: 'W2', locationId: 'G1', slotId: 'G1-110', offsetMm: 110 },
      { vehicleId: 'W3', locationId: 'G1', slotId: 'G1-220', offsetMm: 220 },
      { vehicleId: 'L', locationId: 'G2', slotId: 'G2-0', offsetMm: 0 },
    ];
    const generated = generateOrders({
      ...base,
      placements: three,
      seed: 1,
      count: 100,
      difficulties: [],
    });
    if (generated.status !== 'ok') throw new Error();
    const offer = generated.offers.find((entry) => entry.params.family === 'reverse');
    if (!offer || offer.params.family !== 'reverse') throw new Error('Testvoraussetzung');
    const result = traitVariants({
      ...base,
      placements: three,
      offer,
      locoId: 'L',
      traitId: 'trait-09',
      option: 'freeOrder',
      seed: 3,
    });
    if (result.status !== 'ok') throw new Error(result.message);
    for (const variant of result.variants) {
      if (variant.params.family !== 'reverse') throw new Error();
      expect(variant.params.targetOrder?.join()).not.toBe(offer.params.wagons.join());
      expect(variant.text).toMatch(/Sortiere die Wagen/);
    }
    expect(result.variants.length).toBeGreaterThan(0);
  });

  it('Disponent ohne weiteren Standort: ehrlicher Hinweis statt Variante', () => {
    const offer = offersOf().find((entry) => entry.params.family === 'single');
    if (!offer) throw new Error();
    const result = traitVariants({
      ...base,
      offer,
      locoId: 'L',
      traitId: 'trait-02',
      option: 'redrawLocation',
      slot: 1,
      seed: 3,
    });
    expect(result.status).toBe('none');
  });

  it('Improvisation: ein anderer geprüfter Auftrag', () => {
    const offer = offersOf()[0];
    if (!offer) throw new Error();
    const result = traitVariants({
      ...base,
      offer,
      locoId: 'L',
      traitId: 'trait-04',
      option: 'replaceOrder',
      seed: 9,
    });
    if (result.status !== 'ok') throw new Error();
    expect(result.variants[0]?.text).not.toBe(offer.text);
  });
});

describe('Musterlösung in Worten', () => {
  it('beschreibt jede Fahrt mit Lok, geschobenen und gezogenen Wagen', async () => {
    const { describeSolution } = await import('../src/domain/shunting/describe');
    const { model, state, content } = world();
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W1'] }] };
    const result = solve(model, state, goal, ['L']);
    if (result.status !== 'SOLVED') throw new Error();
    const steps = describeSolution(content, model, state, result.moves, (id) => `[${id}]`);
    expect(steps).toHaveLength(result.moves.length);
    expect(steps[0]?.text).toMatch(/^\[L\] fährt von „Gleis 1“ nach .+\.$/);
    expect(steps.some((step) => step.text.includes('[W1]'))).toBe(true);
  });
});
