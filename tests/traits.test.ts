import { describe, expect, it } from 'vitest';
import type { Placement, SessionLocomotive, SessionVehicle } from '../src/domain/session/session';
import { buildNetwork } from '../src/domain/shunting/network';
import {
  conditionMismatch,
  goalSatisfied,
  type Goal,
  type GoalCondition,
} from '../src/domain/shunting/goal';
import { createModel, stateFromPlacements } from '../src/domain/shunting/state';
import { setLocationPurpose } from '../src/domain/track/locations';
import type { LayoutContent } from '../src/domain/track/layout';
import {
  allTraitRules,
  locoRules,
  locoUsage,
  traitEnvironment,
  traitRule,
  usageLimits,
} from '../src/domain/traits/traitRules';
import { traitLibrary } from '../src/library/traits';
import {
  candidateFromParams,
  createContext,
  evaluateCandidate,
  generateOrders,
  type OrderContextInput,
} from '../src/generator/orders';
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
  it('kennt alle 19 Eigenschaften der Bibliothek, jede mit gültigem Regeltext', () => {
    expect(allTraitRules).toHaveLength(19);
    expect(traitLibrary).toHaveLength(19);
    for (const trait of traitLibrary) {
      expect(traitRule(trait.id)).toBeDefined();
      expect(trait.text.length).toBeGreaterThan(10);
      expect(trait.text).not.toMatch(/Partie|\bdu\b|darfst/);
    }
    expect(traitRule('trait-05')?.option).toBe('freeTrainOrder');
    expect(traitRule('trait-19')?.kind).toBe('move');
    // Positive Eigenschaften schließen nie aus: keine Filter, Fahrregeln oder Einsatzgrenzen.
    for (const rule of allTraitRules.filter((entry) => entry.kind === 'option')) {
      expect(rule.orderFilter ?? rule.moveRule ?? rule.availability).toBeUndefined();
    }
  });

  it('Rangiergang: nie mehr als ein Wagen je Fahrt, trotzdem lösbar', () => {
    const goal: Goal = { conditions: [{ kind: 'exact', locationId: 'G1', wagonIds: [] }] };
    const { result, model, state, layout, rules } = solveWith('trait-19', goal);
    expect(result.status).toBe('SOLVED');
    if (result.status !== 'SOLVED') return;
    expect(replay(layout, system, model, state, result.moves, goal, rules.moveRule).ok).toBe(true);
    const move = { pulled: 0 } as never;
    expect(rules.moveRule.next('', { move, wagons: ['W1', 'W2'], pullable: 0 })).toBeNull();
    expect(rules.moveRule.next('', { move, wagons: ['W1'], pullable: 0 })).toBe('');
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

  it('Starrer Rangierer: nimmt einen Wagen oder die ganze Gruppe, trennt nie in der Mitte', () => {
    const { env } = world();
    const rule = locoRules('trait-13', 'L', env, noFacts, unused);
    expect(rule.blocked).toBeNull();
    expect(rule.restricted).toBe(true);
    const allowed = (pulled: number, pullable: number) =>
      rule.moveRule.next('', { move: { pulled } as never, wagons: [], pullable }) !== null;
    // Gruppe aus vier Wagen hinter der Lok: 0, 1, 3 (einen stehen lassen) und 4 erlaubt, 2 nicht.
    expect([0, 1, 2, 3, 4].map((pulled) => allowed(pulled, 4))).toEqual([
      true,
      true,
      false,
      true,
      true,
    ]);
    // Mittlerer Wagen (W2 hinter W1) wird Wagen für Wagen freigeräumt: lösbar, Replay prüft.
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W2'] }] };
    const { result, model, state, layout, rules } = solveWith('trait-13', goal);
    expect(result.status).toBe('SOLVED');
    if (result.status !== 'SOLVED') return;
    expect(replay(layout, system, model, state, result.moves, goal, rules.moveRule).ok).toBe(true);
  });

  it('Spezialist: nur Aufträge mit genau einem Wagen, Hilfsfahrten erlaubt', () => {
    const { model, state, env, content } = world();
    const two = { wagonIds: ['W1', 'W2'], positions: [] };
    expect(locoRules('trait-18', 'L', env, two, unused).blocked).toMatch(/mehr als einen/);
    // W2 steht hinter W1: W1 muss beiseite, das ist erlaubt.
    const w2 = { wagonIds: ['W2'], positions: [{ wagonId: 'W2', index: 1, count: 2 }] };
    const rules = locoRules('trait-18', 'L', env, w2, unused);
    expect(rules.blocked).toBeNull();
    const goal: Goal = { conditions: [{ kind: 'front', locationId: 'G2', wagonIds: ['W2'] }] };
    const result = solve(model, state, goal, ['L'], undefined, undefined, rules.moveRule);
    expect(result.status).toBe('SOLVED');
    if (result.status !== 'SOLVED') return;
    expect(replay(content, system, model, state, result.moves, goal, rules.moveRule).ok).toBe(true);
  });

  it('Kurze Reichweite: Wagen aus mehr als einem Gleis schließen die Lok aus', () => {
    const { env } = world();
    const one = { wagonIds: ['W1', 'W2'], positions: [], originIds: ['G1', 'G1'] };
    const two = { wagonIds: ['W1', 'W3'], positions: [], originIds: ['G1', 'G2'] };
    expect(locoRules('trait-14', 'L', env, one, unused).blocked).toBeNull();
    expect(locoRules('trait-14', 'L', env, two, unused).blocked).toMatch(/mehr als einem Gleis/);
    // Ohne markierte Anschlussgleise gilt die Regel trotzdem (jeder Standort ist ein Gleis).
    expect(traitRule('trait-14')?.notApplicable).toBeUndefined();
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
    expect(
      locoRules('trait-17', 'X', env, noFacts, { completed: 3, resting: false }, true).blocked,
    ).toBeNull();
  });

  it('Einsatzgrenzen entfallen, wenn keine andere Lok einsetzbar ist', () => {
    const locos = [
      { vehicleId: 'A', traitId: 'trait-17' },
      { vehicleId: 'B', traitId: 'trait-01' },
    ];
    expect(usageLimits(locos, ['A', 'A', 'A']).get('A')).toEqual({
      reason: expect.stringMatching(/Kraftstoff/) as string,
      lifted: false,
    });
    expect(usageLimits([locos[0]!], ['A', 'A', 'A']).get('A')?.lifted).toBe(true);
    const both = [
      { vehicleId: 'A', traitId: 'trait-17' },
      { vehicleId: 'B', traitId: 'trait-16' },
    ];
    const limits = usageLimits(both, ['A', 'A', 'A', 'B', 'B']);
    expect(limits.get('A')?.lifted).toBe(true);
    expect(limits.get('B')?.lifted).toBe(true);
  });

  it('Ziele für freie Reihenfolge: Zugbildner und Umsetzprofi', () => {
    const { model, state } = world();
    // G1: L, W1, W2 (W1 vorn).
    const frontSet: Goal = {
      conditions: [{ kind: 'frontSet', locationId: 'G1', wagonIds: ['W2', 'W1'] }],
    };
    expect(goalSatisfied(model, state, frontSet)).toBe(true);
    const reordered: GoalCondition = {
      kind: 'reordered',
      locationId: 'G1',
      wagonIds: ['W1', 'W2'],
      notOrder: ['W1', 'W2'],
    };
    expect(conditionMismatch(model, state, reordered)).toBe(1);
    expect(conditionMismatch(model, state, { ...reordered, notOrder: ['W2', 'W1'] })).toBe(0);
    expect(conditionMismatch(model, state, frontSet.conditions[0]!)).toBe(0);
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
      // Technische Gründe (Zeitbudget) erscheinen nie in der Oberfläche.
      for (const entry of offer.ineligible) expect(entry.reason).not.toMatch(/Zeitbudget/);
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
    // Neu losen: genau ein Ergebnis.
    expect(result.variants).toHaveLength(1);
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
    expect(result.variants).toHaveLength(1);
    const variant = result.variants[0]!;
    if (variant.params.family !== 'reverse') throw new Error();
    expect(variant.params.anyOrder).toBe(true);
    expect(variant.goal.conditions[0]).toMatchObject({
      kind: 'reordered',
      notOrder: offer.params.wagons,
    });
    expect(variant.text).toMatch(/Jede andere Reihenfolge/);
    // Die Musterlösung endet in einer anderen Reihenfolge als zu Beginn (Replay geprüft).
    expect(variant.solution.moves.length).toBeGreaterThan(0);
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
    expect(result.variants[0]?.eligibleLocoIds).toContain('L');
  });

  it('Plan B: erledigter Auftrag mit denselben Standorten aus dem aktuellen Zustand', () => {
    const offer = offersOf().find((entry) => entry.params.family === 'single');
    if (!offer || offer.params.family !== 'single') throw new Error('Testvoraussetzung');
    const result = traitVariants({
      ...base,
      locomotives: [{ vehicleId: 'L', traitId: 'trait-06' }],
      offer,
      locoId: 'L',
      traitId: 'trait-06',
      option: 'repeatOrder',
      seed: 1,
    });
    if (result.status !== 'ok') throw new Error(result.message);
    const variant = result.variants[0]!;
    if (variant.params.family !== 'single') throw new Error();
    expect(variant.params.source).toBe(offer.params.source);
    expect(variant.params.target).toBe(offer.params.target);
    expect(variant.derivedFrom?.fromOfferId).toBe(offer.id);
  });

  it('Taktiker gilt nicht für Tausch; Meisterdisponent ohne weitere Standorte gibt Hinweis', () => {
    const swap = offersOf().find((entry) => entry.params.family === 'swap');
    if (swap) {
      expect(traitRule('trait-07')?.optionApplies?.(swap.params)).toBe(false);
      const result = traitVariants({
        ...base,
        offer: swap,
        locoId: 'L',
        traitId: 'trait-07',
        option: 'assignLocations',
        seed: 1,
      });
      expect(result.status).toBe('none');
    }
    const single = offersOf().find((entry) => entry.params.family === 'single');
    if (!single) throw new Error();
    const extra = traitVariants({
      ...base,
      offer: single,
      locoId: 'L',
      traitId: 'trait-08',
      option: 'extraLocationChoice',
      seed: 1,
    });
    expect(extra.status).toBe('none');
  });

  it('Zugbildner: Reihenfolge bei der Zugbildung frei', () => {
    const three: Placement[] = [
      { vehicleId: 'L', locationId: 'G1', slotId: '', offsetMm: 0 },
      { vehicleId: 'W1', locationId: 'G1', slotId: '', offsetMm: 110 },
      { vehicleId: 'W2', locationId: 'G2', slotId: '', offsetMm: 0 },
      { vehicleId: 'W3', locationId: 'G2', slotId: '', offsetMm: 100 },
    ];
    const generated = generateOrders({
      ...base,
      placements: three,
      seed: 2,
      count: 200,
      difficulties: [],
    });
    if (generated.status !== 'ok') throw new Error();
    const offer = generated.offers.find((entry) => entry.params.family === 'train');
    if (!offer) return; // Ohne Zugbildungsangebot in dieser Lage nichts zu prüfen.
    expect(traitRule('trait-05')?.optionApplies?.(offer.params)).toBe(true);
    const result = traitVariants({
      ...base,
      placements: three,
      offer,
      locoId: 'L',
      traitId: 'trait-05',
      option: 'freeTrainOrder',
      seed: 1,
    });
    if (result.status !== 'ok') throw new Error(result.message);
    const variant = result.variants[0]!;
    expect(variant.goal.conditions[0]?.kind).toBe('frontSet');
    expect(variant.text).toMatch(/Reihenfolge ist beliebig/);
  });
});

describe('Fahrtbeschränkte Loks', () => {
  it('Schwacher Motor: zweiter Rechenlauf statt vorschnell ungeeignet', () => {
    const { model, state } = world();
    const rules = locoRules('trait-11', 'L', world().env, noFacts, unused);
    // Räumen von Gleis 1 (zwei Wagen): kleinstes Knotenbudget, mit dem die schwache Lok löst.
    const goal: Goal = { conditions: [{ kind: 'exact', locationId: 'G1', wagonIds: [] }] };
    let need = 0;
    for (let nodes = 1; nodes <= 20_000; nodes += 1) {
      const result = solve(
        model,
        state,
        goal,
        ['L'],
        { maxNodes: nodes, timeMs: 1e9, breadthShare: 1 },
        undefined,
        rules.moveRule,
      );
      if (result.status === 'SOLVED') {
        need = nodes;
        break;
      }
    }
    expect(need).toBeGreaterThan(1);
    const created = createContext({
      content: shuntingLayout().content,
      system,
      vehicles,
      locomotives: [{ vehicleId: 'L', traitId: 'trait-11' }],
      placements,
      stateRevision: 1,
      // Erster Lauf reicht nicht (knapp unter dem Bedarf), der zweite (doppelt) schon.
      budget: { maxNodes: need - 1, timeMs: 1e9, breadthShare: 1 },
    });
    if (created.status !== 'ok') throw new Error();
    const candidate = candidateFromParams(created.context, {
      family: 'clear',
      location: 'G1',
      wagons: ['W1', 'W2'],
    });
    const evaluation = evaluateCandidate(created.context, candidate, { id: 'x', seed: 1 });
    expect(evaluation.status).toBe('solved');
    if (evaluation.status !== 'solved') return;
    expect(evaluation.offer.eligibleLocoIds).toEqual(['L']);
    for (const move of evaluation.offer.solutions.L?.moves ?? []) {
      expect(move.pulled).toBeLessThanOrEqual(2);
    }
  });
});

describe('Eingeparkte Lok (15.12.2026)', () => {
  it('bleibt geeignet; die andere Lok parkt in der Musterlösung allein um', () => {
    const created = createContext({
      content: shuntingLayout().content,
      system,
      vehicles: [...vehicles, vehicle('L2', 'locomotive', 110)],
      locomotives: [
        { vehicleId: 'L', traitId: '' },
        { vehicleId: 'L2', traitId: '' },
      ],
      placements: [
        { vehicleId: 'L2', locationId: 'G1', slotId: 'G1-0', offsetMm: 0 },
        { vehicleId: 'L', locationId: 'G1', slotId: 'G1-110', offsetMm: 110 },
        { vehicleId: 'W1', locationId: 'G2', slotId: 'G2-0', offsetMm: 0 },
      ],
      stateRevision: 1,
    });
    if (created.status !== 'ok') throw new Error(created.status);
    const candidate = candidateFromParams(created.context, {
      family: 'clear',
      location: 'G2',
      wagons: ['W1'],
    });
    const evaluation = evaluateCandidate(created.context, candidate, { id: 'x', seed: 1 });
    if (evaluation.status !== 'solved') throw new Error(evaluation.status);
    expect(evaluation.offer.eligibleLocoIds).toContain('L');
    const moves = evaluation.offer.solutions.L?.moves ?? [];
    expect(moves.some((move) => move.locoId === 'L2')).toBe(true);
    expect(moves.filter((move) => move.locoId === 'L2').every((move) => move.pulled === 0)).toBe(
      true,
    );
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
