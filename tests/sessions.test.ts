import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Layout } from '../src/domain/track/layout';
import { generateSetup } from '../src/generator/setup';
import { openDatabase, type RangiermeisterDatabase } from '../src/storage/db';
import { ConcurrentEditError, Repository } from '../src/storage/repository';
import { SessionError, SessionRepository, type DraftInput } from '../src/storage/sessions';
import { setupLayout, system, traits, vehicle } from './fixtures/setupLayout';

let dbName: string;
let db: RangiermeisterDatabase;
let repo: Repository;
let sessions: SessionRepository;
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 11, 10, 0, tick++)).toISOString();

const wagons = Array.from({ length: 6 }, (_, i) => vehicle(`w-${i}`, 'wagon', 100, i % 2 ? 4 : 2));
const locomotives = [vehicle('lok-1', 'locomotive', 110), vehicle('lok-2', 'locomotive', 120)];

beforeEach(() => {
  tick = 0;
  dbName = `test-${crypto.randomUUID()}`;
  db = openDatabase(dbName);
  repo = new Repository(db, clock);
  sessions = new SessionRepository(db, clock);
});

afterEach(async () => {
  db.close();
  await openDatabase(dbName).delete();
});

async function releasedLayout(): Promise<Layout> {
  const created = await repo.createLayout(setupLayout(), system.id, { kind: 'new' });
  return repo.releaseLayout(created.id, created.revision, system);
}

function draftInput(layout: Layout, seed = 1): DraftInput {
  const result = generateSetup({
    content: layout,
    system,
    locomotives,
    wagons,
    traits,
    locomotiveCount: 2,
    wagonCount: 5,
    twoAxleShare: 0.6,
    seed,
  });
  if (result.status !== 'ok') throw new Error(result.status);
  return {
    layoutId: layout.id,
    system,
    vehicles: [...wagons, ...locomotives],
    traits,
    settings: { locomotiveCount: 2, wagonCount: 5, dieRoll: null, twoAxleShare: 0.6 },
    setup: result.setup,
  };
}

describe('Betriebstag', () => {
  it('stellt nur freigegebene Anlagen auf', async () => {
    const draft = await repo.createLayout(setupLayout(), system.id, { kind: 'new' });
    await expect(sessions.saveDraft(draftInput(draft))).rejects.toBeInstanceOf(SessionError);
  });

  it('friert Anlage und Fahrzeuge beim Entwurf ein', async () => {
    const layout = await releasedLayout();
    const input = draftInput(layout);
    const session = await sessions.saveDraft(input);
    expect(session.status).toBe('setup');
    expect(session.stateRevision).toBe(0);
    expect(session.vehicles).toHaveLength(7);
    expect(session.traits).toHaveLength(2);

    // Spätere Änderungen an Stammdaten und Eingaben wirken nicht auf die Partie.
    (input.vehicles[0] as { name: string }).name = 'umbenannt';
    await repo.renameLayout(layout.id, 'Neuer Name', layout.revision);
    const stored = await sessions.getSession(session.id);
    expect(stored?.layoutName).toBe(layout.name);
    expect(stored?.vehicles.some((entry) => entry.name === 'umbenannt')).toBe(false);
    expect(stored?.layout.pieces).toEqual(layout.pieces);
  });

  it('weist ungültige Aufstellungen zurück', async () => {
    const layout = await releasedLayout();
    const input = draftInput(layout);
    const [first, second] = input.setup.placements.filter((p) => p.locationId === 'LA');
    const broken = input.setup.placements.map((p) =>
      p === second && first ? { ...p, offsetMm: first.offsetMm } : p,
    );
    await expect(
      sessions.saveDraft({ ...input, setup: { ...input.setup, placements: broken } }),
    ).rejects.toThrow(/überlappen|doppelt/);
  });

  it('macht die Aufstellung erst mit der Bestätigung verbindlich, samt Historie', async () => {
    const layout = await releasedLayout();
    const draft = await sessions.saveDraft(draftInput(layout));
    await expect(sessions.confirmSetup(draft.id, draft.revision + 1)).rejects.toBeInstanceOf(
      ConcurrentEditError,
    );
    const active = await sessions.confirmSetup(draft.id, draft.revision);
    expect(active).toMatchObject({ status: 'active', stateRevision: 1 });
    expect(active.placements).toEqual(draft.setup.placements);
    const history = await sessions.listHistory(draft.id);
    expect(history.map((entry) => [entry.sequence, entry.action, entry.stateRevision])).toEqual([
      [1, 'setupConfirmed', 1],
    ]);
    await expect(sessions.confirmSetup(active.id, active.revision)).rejects.toBeInstanceOf(
      SessionError,
    );
  });

  it('ersetzt einen alten Entwurf und verhindert einen zweiten laufenden Betriebstag', async () => {
    const layout = await releasedLayout();
    const first = await sessions.saveDraft(draftInput(layout, 1));
    const second = await sessions.saveDraft(draftInput(layout, 2));
    expect((await sessions.listSessions()).map((s) => s.id)).toEqual([second.id]);
    expect(await sessions.getSession(first.id)).toBeUndefined();
    await sessions.confirmSetup(second.id, second.revision);
    await expect(sessions.saveDraft(draftInput(layout, 3))).rejects.toThrow(/läuft bereits/);
  });

  it('übersteht ein Neuladen und lässt sich beenden', async () => {
    const layout = await releasedLayout();
    const draft = await sessions.saveDraft(draftInput(layout));
    await sessions.confirmSetup(draft.id, draft.revision);
    db.close();

    db = openDatabase(dbName);
    const reopened = new SessionRepository(db, clock);
    const current = await reopened.currentSession();
    expect(current).toMatchObject({ id: draft.id, status: 'active' });
    const ended = await reopened.endSession(current!.id, current!.revision);
    expect(ended.status).toBe('ended');
    expect(await reopened.currentSession()).toBeUndefined();
    expect((await reopened.listHistory(draft.id)).map((entry) => entry.action)).toEqual([
      'setupConfirmed',
      'sessionEnded',
    ]);
  });

  it('verwirft Entwürfe, aber keine laufenden Betriebstage', async () => {
    const layout = await releasedLayout();
    const draft = await sessions.saveDraft(draftInput(layout));
    await sessions.discardDraft(draft.id);
    expect(await sessions.currentSession()).toBeUndefined();
    const next = await sessions.saveDraft(draftInput(layout));
    const active = await sessions.confirmSetup(next.id, next.revision);
    await sessions.discardDraft(active.id);
    expect((await sessions.currentSession())?.status).toBe('active');
  });
});
