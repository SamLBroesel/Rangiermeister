import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Session } from '../src/domain/session/session';
import type { OrderOffer } from '../src/domain/shunting/order';
import { generateSetup } from '../src/generator/setup';
import { openDatabase, type RangiermeisterDatabase } from '../src/storage/db';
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
    twoAxleShare: 0.6,
    seed: 1,
  });
  if (result.status !== 'ok') throw new Error(result.status);
  const draft = await sessions.saveDraft({
    layoutId: layout.id,
    system,
    vehicles: [...wagons, ...locomotives],
    traits,
    settings: { locomotiveCount: 2, wagonCount: 3, dieRoll: null, twoAxleShare: 0.6 },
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
    const order = await orders.selectOrder(session.id, offer('a', { eligibleLocoIds: ['lok-1'] }));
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
