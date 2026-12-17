import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { currentSolutions } from '../src/domain/session/orderRecord';
import { rankedRuns } from '../src/domain/session/scenario';
import type { Placement, Session } from '../src/domain/session/session';
import type { OrderOffer } from '../src/domain/shunting/order';
import { generateSetup } from '../src/generator/setup';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, shuntingPositionOf } from '../src/domain/shunting/state';
import { openDatabase, type RangiermeisterDatabase } from '../src/storage/db';
import type { SessionEvent } from '../src/domain/session/events';
import { GameRepository } from '../src/storage/game';
import { ScenarioRepository } from '../src/storage/scenarios';
import { OrderRepository } from '../src/storage/orders';
import { ConcurrentEditError, Repository } from '../src/storage/repository';
import { SessionError, SessionRepository } from '../src/storage/sessions';
import { setupLayout, system, traits, vehicle } from './fixtures/setupLayout';

let dbName: string;
let db: RangiermeisterDatabase;
let sessions: SessionRepository;
let orders: OrderRepository;
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 11, 10, 0, tick++)).toISOString();

const wagons = Array.from({ length: 4 }, (_, i) => vehicle(`w-${i}`, 'wagon', 100));
const locomotives = [vehicle('lok-1', 'locomotive', 110), vehicle('lok-2', 'locomotive', 120)];

beforeEach(() => {
  tick = 0;
  dbName = `test-${crypto.randomUUID()}`;
  db = openDatabase(dbName);
  sessions = new SessionRepository(db, clock);
  orders = new OrderRepository(db, clock);
});

afterEach(async () => {
  db.close();
  await openDatabase(dbName).delete();
});

/** Laufender Betriebstag; lok-1 hat „Ortskenntnis“, lok-2 „Improvisation“. */
async function activeSession(): Promise<Session> {
  const repo = new Repository(db, clock);
  const created = await repo.createLayout(setupLayout(), system.id, { kind: 'new' });
  const layout = await repo.releaseLayout(created.id, created.revision, system);
  const result = generateSetup({
    content: layout,
    system,
    locomotives,
    wagons,
    traits,
    locomotiveCount: 2,
    wagonCount: 3,

    seed: 1,
  });
  if (result.status !== 'ok') throw new Error(result.status);
  const draft = await sessions.saveDraft({
    layoutId: layout.id,
    system,
    vehicles: [...wagons, ...locomotives],
    traits,
    settings: { locomotiveCount: 2, wagonCount: 3, dieRoll: null },
    setup: result.setup,
  });
  const active = await sessions.confirmSetup(draft.id, draft.revision);
  const patched: Session = {
    ...active,
    traits: [
      { id: 'trait-03', name: 'Ortskenntnis', type: 'Positiv', originalText: '' },
      { id: 'trait-04', name: 'Improvisation', type: 'Positiv', originalText: '' },
    ],
    setup: {
      ...active.setup,
      locomotives: [
        { vehicleId: 'lok-1', traitId: 'trait-03' },
        { vehicleId: 'lok-2', traitId: 'trait-04' },
      ],
    },
  };
  await db.sessions.put(patched);
  return patched;
}

function offer(id: string, overrides: Partial<OrderOffer> = {}): OrderOffer {
  const solution = { locoId: 'lok-1', moves: [], optimal: true, goal: { conditions: [] } };
  return {
    id,
    family: 'single',
    params: {
      family: 'single',
      source: 'LA',
      index: 0,
      count: 1,
      wagon: 'w-0',
      target: 'LB',
      side: 'front',
    },
    text: `Testauftrag ${id}`,
    goal: { conditions: [{ kind: 'front', locationId: 'LB', wagonIds: ['w-0'] }] },
    wagonIds: ['w-0'],
    sourceLocationIds: ['LA'],
    targetLocationIds: ['LB'],
    eligibleLocoIds: ['lok-1', 'lok-2'],
    solutions: { 'lok-1': solution, 'lok-2': { ...solution, locoId: 'lok-2' } },
    solution,
    ineligible: [],
    difficulty: 'easy',
    sourceRevision: 1,
    seed: 1,
    generatorVersion: 'test',
    solverVersion: 'test',
    traitRuleVersion: 'test',
    ...overrides,
  };
}

describe('Auftragsauswahl', () => {
  it('übernimmt ein Angebot mit Historie und erlaubt nur einen offenen Auftrag', async () => {
    const session = await activeSession();
    const order = await orders.selectOrder(session.id, offer('a'));
    expect(order).toMatchObject({ number: 1, status: 'selected', locoId: null });
    await expect(orders.selectOrder(session.id, offer('b'))).rejects.toBeInstanceOf(SessionError);
    const history = await sessions.listHistory(session.id);
    expect(history.at(-1)).toMatchObject({
      action: 'orderSelected',
      summary: 'Auftrag 001 gewählt: Testauftrag a',
    });
    expect((await orders.currentOrder(session.id))?.id).toBe(order.id);
  });

  it('lehnt Angebote aus älteren Zuständen ab', async () => {
    const session = await activeSession();
    await expect(orders.selectOrder(session.id, offer('a', { sourceRevision: 0 }))).rejects.toThrow(
      /älteren Anlagenzustand/,
    );
  });

  it('wählt nur geeignete Loks und prüft Revisionen', async () => {
    const session = await activeSession();
    const single = offer('a');
    const order = await orders.selectOrder(
      session.id,
      offer('a', { eligibleLocoIds: ['lok-1'], solutions: { 'lok-1': single.solution } }),
    );
    expect(order.locoId).toBe('lok-1');
    await expect(orders.chooseLoco(order.id, order.revision, 'lok-2')).rejects.toBeInstanceOf(
      SessionError,
    );
    const chosen = await orders.chooseLoco(order.id, order.revision, 'lok-1');
    await expect(orders.chooseLoco(order.id, order.revision, 'lok-1')).rejects.toBeInstanceOf(
      ConcurrentEditError,
    );
    const revealed = await orders.revealSteps(chosen.id, chosen.revision, 2);
    expect(revealed.revealedSteps).toBe(2);
  });

  it('übernimmt Auftrag und Lok zusammen, nur mit geeigneter Lok', async () => {
    const session = await activeSession();
    const single = offer('a');
    const both = offer('a', {
      eligibleLocoIds: ['lok-1', 'lok-2'],
      solutions: { 'lok-1': single.solution, 'lok-2': single.solution },
    });
    await expect(
      orders.selectOrder(session.id, offer('a', { eligibleLocoIds: ['lok-1'] }), undefined, {
        locoId: 'lok-2',
      }),
    ).rejects.toBeInstanceOf(SessionError);
    const order = await orders.selectOrder(session.id, both, undefined, { locoId: 'lok-2' });
    expect(order.locoId).toBe('lok-2');
  });

  it('übernimmt Varianten nur einmal je Auftrag und nur mit der Lok der Eigenschaft', async () => {
    const session = await activeSession();
    const order = await orders.selectOrder(session.id, offer('a'));
    const variant = offer('a-v1', {
      text: 'Getauscht',
      derivedFrom: { fromOfferId: 'a', traitId: 'trait-03', option: 'swapSourceTarget' },
    });
    const use = { traitId: 'trait-03', option: 'swapSourceTarget' as const, locoId: 'lok-1' };
    await expect(
      orders.applyVariant(order.id, order.revision, variant, { ...use, locoId: 'lok-2' }),
    ).rejects.toThrow(/gehört nicht zur gewählten Lok/);
    const applied = await orders.applyVariant(order.id, order.revision, variant, use);
    expect(applied.offer.text).toBe('Getauscht');
    expect(applied.originalOffer.text).toBe('Testauftrag a');
    expect(applied.traitUses).toHaveLength(1);
    const again = offer('a-v2', {
      derivedFrom: { fromOfferId: 'a-v1', traitId: 'trait-03', option: 'swapSourceTarget' },
    });
    await expect(orders.applyVariant(applied.id, applied.revision, again, use)).rejects.toThrow(
      /bereits eingesetzt/,
    );
    const history = await sessions.listHistory(session.id);
    expect(history.at(-1)?.summary).toBe('Eigenschaft „Ortskenntnis“ eingesetzt: Getauscht');
  });

  it('nach dem Einsatz einer Eigenschaft steht die Lok fest', async () => {
    const session = await activeSession();
    let order = await orders.selectOrder(session.id, offer('a'));
    order = await orders.chooseLoco(order.id, order.revision, 'lok-2');
    const variant = offer('a-v1', {
      derivedFrom: { fromOfferId: 'a', traitId: 'trait-03', option: 'swapSourceTarget' },
    });
    // Einsetzen wechselt auf die Lok der Eigenschaft …
    const applied = await orders.applyVariant(order.id, order.revision, variant, {
      traitId: 'trait-03',
      option: 'swapSourceTarget',
      locoId: 'lok-1',
    });
    expect(applied.locoId).toBe('lok-1');
    // … danach ist kein Wechsel mehr möglich.
    await expect(orders.chooseLoco(applied.id, applied.revision, 'lok-2')).rejects.toThrow(
      /steht durch die eingesetzte Eigenschaft fest/,
    );
    const replaced = offer('a-x1', {
      derivedFrom: { fromOfferId: 'a-v1', traitId: 'trait-04', option: 'replaceOrder' },
    });
    await expect(
      orders.applyVariant(applied.id, applied.revision, replaced, {
        traitId: 'trait-04',
        option: 'replaceOrder',
        locoId: 'lok-2',
      }),
    ).rejects.toThrow(/bereits fest/);
  });

  it('Gelungene Planung: neu gezogenes Angebot mit der Lok, einmal je Betriebstag', async () => {
    const base = await activeSession();
    const session: Session = {
      ...base,
      traits: [
        ...base.traits,
        { id: 'trait-10', name: 'Gelungene Planung', type: 'Positiv', originalText: '' },
      ],
      setup: {
        ...base.setup,
        locomotives: [
          { vehicleId: 'lok-1', traitId: 'trait-03' },
          { vehicleId: 'lok-2', traitId: 'trait-10' },
        ],
      },
    };
    await db.sessions.put(session);
    await expect(
      orders.selectOrder(session.id, offer('n1'), { traitId: 'trait-10', locoId: 'lok-1' }),
    ).rejects.toThrow(/gehört nicht/);
    const chosen = await orders.selectOrder(session.id, offer('n1'), {
      traitId: 'trait-10',
      locoId: 'lok-2',
    });
    expect(chosen).toMatchObject({ locoId: 'lok-2' });
    expect(chosen.traitUses[0]).toMatchObject({ traitId: 'trait-10', option: 'redrawOffers' });
    const history = await sessions.listHistory(session.id);
    expect(history.at(-1)?.summary).toMatch(/\(Gelungene Planung\)/);
    await orders.discardOrder(chosen.id, chosen.revision);
    await expect(
      orders.selectOrder(session.id, offer('n2'), { traitId: 'trait-10', locoId: 'lok-2' }),
    ).rejects.toThrow(/bereits eingesetzt/);
  });

  it('Improvisation nur einmal je Betriebstag', async () => {
    const session = await activeSession();
    const use = { traitId: 'trait-04', option: 'replaceOrder' as const, locoId: 'lok-2' };
    const first = await orders.selectOrder(session.id, offer('a'));
    await orders.applyVariant(
      first.id,
      first.revision,
      offer('a-x', {
        derivedFrom: { fromOfferId: 'a', traitId: 'trait-04', option: 'replaceOrder' },
      }),
      use,
    );
    const current = await orders.currentOrder(session.id);
    if (!current) throw new Error();
    await orders.discardOrder(current.id, current.revision);
    const second = await orders.selectOrder(session.id, offer('b'));
    expect(second.number).toBe(2);
    await expect(
      orders.applyVariant(
        second.id,
        second.revision,
        offer('b-x', {
          derivedFrom: { fromOfferId: 'b', traitId: 'trait-04', option: 'replaceOrder' },
        }),
        use,
      ),
    ).rejects.toThrow(/Betriebstag bereits eingesetzt/);
  });

  it('verwirft die Auswahl ohne Zustandsänderung', async () => {
    const session = await activeSession();
    const order = await orders.selectOrder(session.id, offer('a'));
    const discarded = await orders.discardOrder(order.id, order.revision);
    expect(discarded.status).toBe('discarded');
    expect(await orders.currentOrder(session.id)).toBeUndefined();
    expect((await sessions.getSession(session.id))?.stateRevision).toBe(1);
    await expect(orders.chooseLoco(order.id, discarded.revision, 'lok-1')).rejects.toThrow(
      /nicht mehr offen/,
    );
  });
});

describe('Spielablauf', () => {
  let game: GameRepository;
  beforeEach(() => {
    game = new GameRepository(db, clock);
  });

  function wagonsOf(session: Session): string[] {
    return session.placements
      .map((placement) => placement.vehicleId)
      .filter((id) => id.startsWith('w-'));
  }

  /** Alle Wagen in Gleis B (Folge ab Zufahrt), beide Loks in Gleis A. */
  function captured(session: Session, wagonOrder: string[]): Placement[] {
    let offset = 0;
    const wagons = wagonOrder.map((vehicleId) => {
      const placement = { vehicleId, locationId: 'LB', slotId: '', offsetMm: offset };
      offset += 100;
      return placement;
    });
    return [
      ...wagons,
      { vehicleId: 'lok-1', locationId: 'LA', slotId: '', offsetMm: 0 },
      { vehicleId: 'lok-2', locationId: 'LA', slotId: '', offsetMm: 110 },
    ].filter((p) => session.vehicles.some((v) => v.id === p.vehicleId));
  }

  function goalOffer(id: string, wagon: string, overrides: Partial<OrderOffer> = {}): OrderOffer {
    const goal = { conditions: [{ kind: 'front' as const, locationId: 'LB', wagonIds: [wagon] }] };
    const solution = { locoId: 'lok-1', moves: [], optimal: true, goal };
    return offer(id, {
      goal,
      wagonIds: [wagon],
      solutions: { 'lok-1': solution, 'lok-2': { ...solution, locoId: 'lok-2' } },
      solution,
      ...overrides,
    });
  }

  it('schließt nur ab, wenn der erfasste Zustand das Ziel erfüllt', async () => {
    const session = await activeSession();
    const [first, ...rest] = wagonsOf(session);
    if (!first) throw new Error();
    let order = await orders.selectOrder(session.id, goalOffer('a', first));
    const wrong = captured(session, [...rest, first]);
    await expect(
      game.completeOrder(order.id, { sessionRevision: session.revision }, wrong, system),
    ).rejects.toThrow(/Wähle zuerst die Lok/);
    order = await orders.chooseLoco(order.id, order.revision, 'lok-1');
    await expect(
      game.completeOrder(order.id, { sessionRevision: session.revision }, wrong, system),
    ).rejects.toThrow(/nicht erfüllt/);
    const right = captured(session, [first, ...rest]);
    const next = await game.completeOrder(
      order.id,
      { sessionRevision: session.revision, orderRevision: order.revision },
      right,
      system,
    );
    expect(next.stateRevision).toBe(2);
    expect(next.placements).toEqual(right);
    expect((await orders.getOrder(order.id))?.status).toBe('completed');
    expect(await orders.completedLocoIds(session.id)).toEqual(['lok-1']);
    expect((await sessions.listHistory(session.id)).at(-1)?.action).toBe('orderCompleted');
  });

  it('prüft erfasste Zustände: vollständig, keine Doppelungen, keine Überbelegung', async () => {
    const session = await activeSession();
    const wagons = wagonsOf(session);
    const full = captured(session, wagons);
    await expect(
      game.recordState(session.id, session.revision, full.slice(1), system),
    ).rejects.toThrow(/fehlt/);
    const crowded = full.map((p) => ({ ...p, locationId: 'LL' }));
    await expect(game.recordState(session.id, session.revision, crowded, system)).rejects.toThrow(
      /überbelegt/,
    );
    const saved = await game.recordState(session.id, session.revision, full, system);
    expect(saved.stateRevision).toBe(2);
    expect((await sessions.listHistory(session.id)).at(-1)?.action).toBe('stateCorrected');
  });

  it('Rangierpositionen nur im Zwischenstand eines offenen Auftrags; Verwerfen dann gesperrt', async () => {
    // Lokgleis ohne Standort: sein Abschnitt wird zur Rangierposition.
    const active = await activeSession();
    const session: Session = {
      ...active,
      layout: {
        ...active.layout,
        locations: active.layout.locations.filter((location) => location.id !== 'LL'),
      },
    };
    await db.sessions.put(session);
    const network = buildNetwork(session.layout, system);
    const model = createModel(network, session.vehicles);
    const position = [...network.shuntingPositions.keys()].find((id) =>
      shuntingPositionOf(model, id),
    );
    if (!position) throw new Error('Testanlage ohne Rangierposition');
    const [first, ...rest] = wagonsOf(session);
    if (!first) throw new Error();
    const onShunting = [
      ...captured(session, rest),
      { vehicleId: first, locationId: position, slotId: '', offsetMm: 0 },
    ];
    // Ohne offenen Auftrag (Korrektur): nur Standorte.
    await expect(
      game.recordState(session.id, session.revision, onShunting, system),
    ).rejects.toThrow(/Rangierposition/);
    const order = await orders.selectOrder(session.id, goalOffer('a', first));
    const recorded = await game.recordState(session.id, session.revision, onShunting, system);
    expect(recorded.placements.some((entry) => entry.locationId === position)).toBe(true);
    const current = await orders.getOrder(order.id);
    await expect(orders.discardOrder(order.id, current!.revision)).rejects.toThrow(
      /Rangierpositionen/,
    );
    // Abbrechen verlangt ebenfalls alle Fahrzeuge in Standorten.
    await expect(
      game.abortOrder(
        order.id,
        { sessionRevision: recorded.revision, orderRevision: current!.revision },
        onShunting,
        system,
      ),
    ).rejects.toThrow(/Rangierposition/);
  });

  it('Zwischenstand macht Lösungen ungültig, neu berechnete gelten für die Lokwahl', async () => {
    const session = await activeSession();
    const [first, ...rest] = wagonsOf(session);
    if (!first) throw new Error();
    const order = await orders.selectOrder(session.id, goalOffer('a', first));
    expect(currentSolutions(order, 1)).not.toBeNull();
    const moved = await game.recordState(
      session.id,
      session.revision,
      captured(session, [...rest, first]),
      system,
    );
    expect((await sessions.listHistory(session.id)).at(-1)?.action).toBe('stateRecorded');
    const stale = await orders.getOrder(order.id);
    if (!stale) throw new Error();
    expect(currentSolutions(stale, moved.stateRevision)).toBeNull();
    const only = { locoId: 'lok-2', moves: [], optimal: true, goal: order.offer.goal };
    await game.storeSolutions(
      order.id,
      { sessionRevision: moved.revision, orderRevision: stale.revision },
      moved.stateRevision,
      { 'lok-2': only },
    );
    const fresh = await orders.getOrder(order.id);
    if (!fresh) throw new Error();
    expect(currentSolutions(fresh, moved.stateRevision)).toEqual({ 'lok-2': only });
    await expect(orders.chooseLoco(order.id, fresh.revision, 'lok-1')).rejects.toThrow(
      /nicht geeignet/,
    );
    await orders.chooseLoco(order.id, fresh.revision, 'lok-2');
  });

  it('Abbruch übernimmt den Istzustand; Beenden nur ohne offenen Auftrag', async () => {
    const session = await activeSession();
    const order = await orders.selectOrder(session.id, offer('a'));
    await expect(sessions.endSession(session.id, session.revision)).rejects.toThrow(/noch offen/);
    const placements = captured(session, wagonsOf(session));
    const next = await game.abortOrder(
      order.id,
      { sessionRevision: session.revision },
      placements,
      system,
    );
    expect((await orders.getOrder(order.id))?.status).toBe('aborted');
    expect(next.placements).toEqual(placements);
    expect((await sessions.listHistory(session.id)).at(-1)?.action).toBe('orderAborted');
    const ended = await sessions.endSession(next.id, next.revision);
    expect(ended.status).toBe('ended');
  });

  it('nach erreichtem Spielende werden keine Aufträge mehr gewählt', async () => {
    const base = await activeSession();
    const session = {
      ...base,
      settings: { ...base.settings, endCondition: { kind: 'orders' as const, count: 1 } },
    };
    await db.sessions.put(session);
    const [first, ...rest] = wagonsOf(session);
    if (!first) throw new Error();
    let order = await orders.selectOrder(session.id, goalOffer('a', first));
    order = await orders.chooseLoco(order.id, order.revision, 'lok-1');
    const next = await game.completeOrder(
      order.id,
      { sessionRevision: session.revision },
      captured(session, [first, ...rest]),
      system,
    );
    await expect(
      orders.selectOrder(session.id, offer('b', { sourceRevision: next.stateRevision })),
    ).rejects.toThrow(/Spielende/);
  });

  it('Plan B wiederholt einen erledigten Auftrag einmal je Betriebstag', async () => {
    const base = await activeSession();
    const session: Session = {
      ...base,
      setup: {
        ...base.setup,
        locomotives: [
          { vehicleId: 'lok-1', traitId: 'trait-03' },
          { vehicleId: 'lok-2', traitId: 'trait-06' },
        ],
      },
    };
    await db.sessions.put(session);
    const [first, ...rest] = wagonsOf(session);
    if (!first) throw new Error();
    let order = await orders.selectOrder(session.id, goalOffer('a', first));
    order = await orders.chooseLoco(order.id, order.revision, 'lok-1');
    const next = await game.completeOrder(
      order.id,
      { sessionRevision: session.revision },
      captured(session, [first, ...rest]),
      system,
    );
    const repeat = (id: string) =>
      goalOffer(id, first, {
        sourceRevision: next.stateRevision,
        derivedFrom: { fromOfferId: 'a', traitId: 'trait-06', option: 'repeatOrder' },
      });
    await expect(
      orders.selectOrder(session.id, repeat('x'), { traitId: 'trait-06', locoId: 'lok-1' }),
    ).rejects.toThrow(/gehört nicht/);
    const again = await orders.selectOrder(session.id, repeat('a2'), {
      traitId: 'trait-06',
      locoId: 'lok-2',
    });
    expect(again).toMatchObject({ locoId: 'lok-2', number: 2 });
    expect(again.traitUses[0]?.option).toBe('repeatOrder');
    await orders.discardOrder(again.id, again.revision);
    await expect(
      orders.selectOrder(session.id, repeat('a3'), { traitId: 'trait-06', locoId: 'lok-2' }),
    ).rejects.toThrow(/bereits eingesetzt/);
  });
});

describe('Phase 6: Spieler, Ereignisse, Szenarien', () => {
  let game: GameRepository;
  let scenarios: ScenarioRepository;
  beforeEach(() => {
    game = new GameRepository(db, clock);
    scenarios = new ScenarioRepository(db, clock);
  });

  const wagonsOf = (session: Session) =>
    session.placements.map((p) => p.vehicleId).filter((id) => id.startsWith('w-'));

  function allIn(_session: Session, order: string[]): Placement[] {
    return [
      ...order.map((vehicleId, i) => ({
        vehicleId,
        locationId: 'LB',
        slotId: '',
        offsetMm: i * 100,
      })),
      { vehicleId: 'lok-1', locationId: 'LA', slotId: '', offsetMm: 0 },
      { vehicleId: 'lok-2', locationId: 'LA', slotId: '', offsetMm: 110 },
    ];
  }

  function goalOffer(id: string, wagon: string, revision: number): OrderOffer {
    const goal = { conditions: [{ kind: 'front' as const, locationId: 'LB', wagonIds: [wagon] }] };
    const solution = { locoId: 'lok-1', moves: [], optimal: true, goal };
    return offer(id, {
      goal,
      wagonIds: [wagon],
      sourceRevision: revision,
      solutions: { 'lok-1': solution },
      eligibleLocoIds: ['lok-1'],
      solution,
    });
  }

  async function complete(session: Session, wagon: string, id: string, step?: number) {
    const fresh = await sessions.getSession(session.id);
    if (!fresh) throw new Error();
    const order = await orders.selectOrder(
      fresh.id,
      goalOffer(id, wagon, fresh.stateRevision),
      undefined,
      step === undefined ? {} : { scenarioStep: step },
    );
    const rest = wagonsOf(fresh).filter((w) => w !== wagon);
    return game.completeOrder(
      order.id,
      { sessionRevision: fresh.revision },
      allIn(fresh, [wagon, ...rest]),
      system,
    );
  }

  it('abwechselnd: Spieler am Zug wird am Auftrag gespeichert', async () => {
    const base = await activeSession();
    const session = { ...base, mode: 'alternating' as const, players: ['Ada', 'Bo'] };
    await db.sessions.put(session);
    const [w] = wagonsOf(session);
    if (!w) throw new Error();
    await complete(session, w, 'a');
    const next = await sessions.getSession(session.id);
    if (!next) throw new Error();
    const second = await orders.selectOrder(next.id, goalOffer('b', w, next.stateRevision));
    const list = await orders.listOrders(session.id);
    expect(list.map((o) => o.playerName)).toEqual(['Ada', 'Bo']);
    expect(second.playerName).toBe('Bo');
  });

  it('Ereignisse: nicht bei offenem Auftrag, sperren die Auswahl, Fahrzeugereignis erhöht die Revision', async () => {
    const session = await activeSession();
    const [w1, w2] = wagonsOf(session);
    if (!w1 || !w2) throw new Error();
    const pickup: SessionEvent = {
      id: 'ev',
      kind: 'pickup',
      status: 'proposed',
      atCompleted: 0,
      change: { removeId: w2 },
      text: 'Abholung',
      proposedAt: '',
    };
    const open = await orders.selectOrder(session.id, offer('o'));
    await expect(game.proposeEvent(session.id, session.revision, pickup)).rejects.toThrow(
      /offenen Auftrags/,
    );
    await orders.discardOrder(open.id, open.revision);
    const proposed = await game.proposeEvent(session.id, session.revision, pickup);
    await expect(orders.selectOrder(session.id, offer('p'))).rejects.toThrow(/Ereignis/);
    const done = await game.confirmEvent(session.id, proposed.revision, 'ev', system);
    expect(done.stateRevision).toBe(2);
    expect(done.vehicles.some((v) => v.id === w2)).toBe(false);
    expect(done.events?.[0]?.status).toBe('done');
    expect((await sessions.listHistory(session.id)).at(-1)?.action).toBe('eventConfirmed');
  });

  it('Szenario: aus Betriebstag speichern, starten, Schritte der Reihe nach, Kampagne mit Übernahme', async () => {
    const session = await activeSession();
    const [w1, w2] = wagonsOf(session);
    if (!w1 || !w2) throw new Error();
    await expect(scenarios.createFromSession(session.id, 'Leer')).rejects.toThrow(/erledigten/);
    await complete(session, w1, 'a');
    await complete(session, w2, 'b');
    const played = await sessions.getSession(session.id);
    if (!played) throw new Error();
    await sessions.endSession(played.id, played.revision);
    const scenario = await scenarios.createFromSession(session.id, ' Morgenschicht ');
    expect(scenario).toMatchObject({ name: 'Morgenschicht', start: session.setup.placements });
    expect(scenario.steps.map((step) => step.offer.id)).toEqual(['a', 'b']);

    const draft = await scenarios.startScenario(scenario.id, system);
    expect(draft).toMatchObject({ status: 'setup', mode: 'scenario' });
    const active = await sessions.confirmSetup(draft.id, draft.revision);
    await expect(complete(active, w2, 'x', 1)).rejects.toThrow(/nächste Szenarioauftrag/);
    await expect(
      orders.selectOrder(active.id, goalOffer('y', w1, active.stateRevision)),
    ).rejects.toThrow(/nächste Szenarioauftrag/);
    const afterFirst = await complete(active, w1, 'a1', 0);
    expect(afterFirst.scenario?.progress).toBe(1);
    const skipped = await game.skipScenarioStep(afterFirst.id, afterFirst.revision, 'Test');
    expect(skipped.scenario?.progress).toBe(2);
    expect(skipped.scenario?.skipped).toBe(1);
    // Letzter Schritt erledigt: Lauf am Szenario vermerkt, ohne Ranglistenplatz (übersprungen).
    const withRun = (await scenarios.listScenarios()).find((entry) => entry.id === scenario.id);
    expect(withRun?.runs).toEqual([
      expect.objectContaining({ sessionId: active.id, number: 1, skippedSteps: 1 }),
    ]);
    expect(rankedRuns(withRun?.runs ?? [])[0]?.rank).toBeNull();
    // Name für die Rangliste, dann frei weiterspielen: Szenario weg, Zustand bleibt.
    await scenarios.nameRun(scenario.id, active.id, '  Testperson ');
    expect((await scenarios.getScenario(scenario.id))?.runs?.[0]?.playerName).toBe('Testperson');
    const free = await game.continueAfterScenario(skipped.id, skipped.revision);
    expect(free.scenario).toBeUndefined();
    expect(free).toMatchObject({ status: 'active', mode: 'solo', placements: skipped.placements });
    expect(free.stateRevision).toBe(skipped.stateRevision);
    expect((await sessions.listHistory(free.id)).at(-1)?.action).toBe('scenarioFinished');
    await expect(game.continueAfterScenario(free.id, free.revision)).rejects.toThrow(
      /nicht abgeschlossen/,
    );
    await sessions.endSession(free.id, free.revision);

    const second = await scenarios.createFromSession(session.id, 'Zweites');
    const campaign = await scenarios.createCampaign('Woche', [scenario.id, second.id]);
    const chapter1 = await scenarios.startScenario(scenario.id, system, {
      campaign: { campaignId: campaign.id, name: 'Woche', chapter: 0 },
    });
    const c1 = await sessions.confirmSetup(chapter1.id, chapter1.revision);
    const moved = allIn(c1, [w2, w1, ...wagonsOf(c1).filter((w) => w !== w1 && w !== w2)]);
    const recorded = await game.recordState(c1.id, c1.revision, moved, system);
    await expect(
      scenarios.startScenario(second.id, system, { takeoverFromSessionId: c1.id }),
    ).rejects.toThrow(/läuft bereits/);
    await sessions.endSession(recorded.id, recorded.revision);
    const chapter2 = await scenarios.startScenario(second.id, system, {
      campaign: { campaignId: campaign.id, name: 'Woche', chapter: 1 },
      takeoverFromSessionId: c1.id,
    });
    expect(chapter2.placements).toEqual(moved);
    expect(chapter2.scenario?.campaign?.chapter).toBe(1);
  });
});
