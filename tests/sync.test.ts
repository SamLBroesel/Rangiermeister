import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/storage/assets';
import { ScenarioRepository } from '../src/storage/scenarios';
import { openDatabase, type RangiermeisterDatabase } from '../src/storage/db';
import { DropboxError, type DropboxMetadata, type WriteMode } from '../src/sync/dropbox/api';
import {
  manifestPath,
  resolveConflict,
  synchronize,
  type RemoteStore,
} from '../src/sync/syncEngine';

/** Dropbox-App-Ordner im Speicher, mit Revisionen und strengen Konflikten wie die echte API. */
class FakeRemote implements RemoteStore {
  files = new Map<string, { content: string; rev: string }>();
  private counter = 0;
  failUploads = false;
  beforeManifestUpload: (() => void) | null = null;

  async download(path: string) {
    const file = this.files.get(path);
    if (!file) throw new DropboxError('not-found', 409, 'path/not_found/');
    return {
      content: file.content,
      metadata: { '.tag': 'file', name: path, rev: file.rev } as DropboxMetadata,
    };
  }

  async upload(path: string, content: string, mode: WriteMode) {
    if (this.failUploads) throw new DropboxError('network', 0, 'Netzwerkfehler: offline');
    if (path === manifestPath && this.beforeManifestUpload) {
      const hook = this.beforeManifestUpload;
      this.beforeManifestUpload = null;
      hook();
    }
    const existing = this.files.get(path);
    if (mode['.tag'] === 'add' && existing)
      throw new DropboxError('conflict', 409, 'path/conflict/file/');
    if (mode['.tag'] === 'update' && existing?.rev !== mode.update) {
      throw new DropboxError('conflict', 409, 'path/conflict/file/');
    }
    const rev = `r${++this.counter}`;
    this.files.set(path, { content, rev });
    return { '.tag': 'file', name: path, rev } as DropboxMetadata;
  }
}

let remote: FakeRemote;
let a: RangiermeisterDatabase;
let b: RangiermeisterDatabase;
const names: string[] = [];

function open(): RangiermeisterDatabase {
  const name = `sync-${crypto.randomUUID()}`;
  names.push(name);
  return openDatabase(name);
}

beforeEach(() => {
  remote = new FakeRemote();
  a = open();
  b = open();
});

afterEach(async () => {
  a.close();
  b.close();
  for (const name of names.splice(0)) await openDatabase(name).delete();
});

const vehicle = (id: string, name: string, revision = 1, extra: Record<string, unknown> = {}) => ({
  id,
  schemaVersion: 1,
  revision,
  updatedAt: `2026-12-11T10:00:0${revision}.000Z`,
  createdAt: '2026-12-11T10:00:00.000Z',
  deleted: false,
  kind: 'wagon',
  name,
  ...extra,
});

const put = (db: RangiermeisterDatabase, table: string, row: Record<string, unknown>) =>
  db.table(table).put(row);
const get = (db: RangiermeisterDatabase, table: string, id: string) =>
  db.table(table).get(id) as Promise<Record<string, unknown> | undefined>;

const run = (sessionId: string, finishedAt: string, number = 1, playerName?: string) => ({
  sessionId,
  number,
  startedAt: '2026-12-17T08:00:00.000Z',
  finishedAt,
  durationMs: Date.parse(finishedAt) - Date.parse('2026-12-17T08:00:00.000Z'),
  skippedSteps: 0,
  ...(playerName ? { playerName } : {}),
});

const scenario = (id: string, revision: number, extra: Record<string, unknown> = {}) => ({
  id,
  schemaVersion: 1,
  revision,
  updatedAt: `2026-12-17T10:00:0${revision}.000Z`,
  createdAt: '2026-12-17T10:00:00.000Z',
  deleted: false,
  name: 'Montagmorgen',
  runs: [],
  ...extra,
});

describe('Szenarien im Abgleich', () => {
  it('generierte und selbst gespeicherte Szenarien kommen samt Läufen auf dem anderen Gerät an', async () => {
    await put(a, 'scenarios', scenario('gen', 1, { origin: 'generated' }));
    await put(
      a,
      'scenarios',
      scenario('own', 1, { origin: 'session', runs: [run('s1', '2026-12-17T08:10:00.000Z')] }),
    );
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    expect((await get(b, 'scenarios', 'gen'))?.origin).toBe('generated');
    expect((await get(b, 'scenarios', 'own'))?.runs).toHaveLength(1);
  });

  it('auf beiden Geräten gespielt: kein Konflikt, Läufe beider Seiten bleiben', async () => {
    await put(a, 'scenarios', scenario('builtin-x', 1));
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    await put(
      a,
      'scenarios',
      scenario('builtin-x', 2, { runs: [run('sa', '2026-12-17T08:20:00.000Z', 1, 'André')] }),
    );
    await put(
      b,
      'scenarios',
      scenario('builtin-x', 2, { runs: [run('sb', '2026-12-17T08:10:00.000Z')] }),
    );
    await synchronize(a, remote, 'A');
    const result = await synchronize(b, remote, 'B');
    expect(result).toMatchObject({ conflicts: 0, merged: 1 });
    expect(await b.syncConflicts.count()).toBe(0);
    await synchronize(a, remote, 'A');
    for (const db of [a, b]) {
      const runs = (await get(db, 'scenarios', 'builtin-x'))?.runs as {
        sessionId: string;
        number: number;
      }[];
      expect(runs.map((r) => [r.sessionId, r.number])).toEqual([
        ['sb', 1],
        ['sa', 2],
      ]);
    }
  });

  it('auf beiden Geräten unabhängig angelegt (feste ID): zusammengeführt statt Konflikt', async () => {
    await put(
      a,
      'scenarios',
      scenario('builtin-y', 1, { runs: [run('sa', '2026-12-17T08:20:00.000Z')] }),
    );
    await put(b, 'scenarios', scenario('builtin-y', 1, { name: 'Montagmorgen (B)' }));
    await synchronize(a, remote, 'A');
    expect((await synchronize(b, remote, 'B')).conflicts).toBe(0);
    await synchronize(a, remote, 'A');
    expect((await get(a, 'scenarios', 'builtin-y'))?.runs).toHaveLength(1);
    expect(await get(a, 'scenarios', 'builtin-y')).toEqual(await get(b, 'scenarios', 'builtin-y'));
  });

  it('ältere Doppel eines mitgelieferten Szenarios werden unter der festen ID zusammengeführt', async () => {
    const repo = new ScenarioRepository(a, () => '2026-12-17T12:00:00.000Z');
    await put(
      a,
      'scenarios',
      scenario('zufall-a', 1, {
        builtInId: 'montagmorgen',
        builtInVersion: 1,
        runs: [run('sa', '2026-12-17T08:20:00.000Z')],
      }),
    );
    await put(
      a,
      'scenarios',
      scenario('zufall-b', 2, {
        builtInId: 'montagmorgen',
        builtInVersion: 1,
        runs: [run('sb', '2026-12-17T08:10:00.000Z', 1, 'André')],
      }),
    );
    await put(a, 'campaigns', {
      ...scenario('k1', 1),
      name: 'Woche',
      scenarioIds: ['zufall-a', 'andere'],
    });
    expect(await repo.consolidateBuiltIns()).toBe(2);
    const list = await repo.listScenarios();
    expect(list.map((entry) => entry.id)).toEqual(['builtin-montagmorgen']);
    expect(list[0]?.runs?.map((r) => [r.sessionId, r.number, r.playerName])).toEqual([
      ['sb', 1, 'André'],
      ['sa', 2, undefined],
    ]);
    expect((await get(a, 'campaigns', 'k1'))?.scenarioIds).toEqual([
      'builtin-montagmorgen',
      'andere',
    ]);
    expect((await repo.getScenario('zufall-a'))?.id).toBe('builtin-montagmorgen');
    expect(await repo.consolidateBuiltIns()).toBe(0);
  });
});

describe('Dropbox-Abgleich', () => {
  it('lädt hoch und auf einem zweiten Gerät herunter', async () => {
    await put(a, 'vehicles', vehicle('v1', 'Kesselwagen'));
    const first = await synchronize(a, remote, 'A');
    expect(first.pushed).toBe(1);
    const second = await synchronize(b, remote, 'B');
    expect(second.pulled).toBe(1);
    expect(await get(b, 'vehicles', 'v1')).toEqual(vehicle('v1', 'Kesselwagen'));
    expect((await synchronize(b, remote, 'B')).pushed).toBe(0);
  });

  it('führt unabhängige Änderungen verschiedener Entitäten zusammen', async () => {
    await put(a, 'vehicles', vehicle('v1', 'Eins'));
    await put(a, 'vehicles', vehicle('v2', 'Zwei'));
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    await put(a, 'vehicles', vehicle('v1', 'Eins neu', 2));
    await put(b, 'vehicles', vehicle('v2', 'Zwei neu', 2));
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    await synchronize(a, remote, 'A');
    for (const db of [a, b]) {
      expect((await get(db, 'vehicles', 'v1'))?.name).toBe('Eins neu');
      expect((await get(db, 'vehicles', 'v2'))?.name).toBe('Zwei neu');
    }
  });

  it('konkurrierende Änderung derselben Entität wird zum Konflikt, ohne Verlust', async () => {
    await put(a, 'vehicles', vehicle('v1', 'Basis'));
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    await put(a, 'vehicles', vehicle('v1', 'Von A', 2));
    await put(b, 'vehicles', vehicle('v1', 'Von B', 2));
    await synchronize(a, remote, 'A');
    const result = await synchronize(b, remote, 'B');
    expect(result.conflicts).toBe(1);
    expect((await get(b, 'vehicles', 'v1'))?.name).toBe('Von B');
    const [conflict] = await b.syncConflicts.toArray();
    expect(conflict?.remoteRow.name).toBe('Von A');
    // B entscheidet sich für die eigene Version: sie wird hochgeladen und kommt bei A an.
    await resolveConflict(b, 'vehicles/v1', 'local');
    await synchronize(b, remote, 'B');
    await synchronize(a, remote, 'A');
    expect((await get(a, 'vehicles', 'v1'))?.name).toBe('Von B');
    expect(await b.syncConflicts.count()).toBe(0);
  });

  it('Dropbox-Version übernehmen und Löschung gegen Änderung', async () => {
    await put(a, 'vehicles', vehicle('v1', 'Basis'));
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    await put(a, 'vehicles', vehicle('v1', 'Basis', 2, { deleted: true }));
    await put(b, 'vehicles', vehicle('v1', 'Geändert', 2));
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    const [conflict] = await b.syncConflicts.toArray();
    expect(conflict).toMatchObject({ remoteDeleted: true, localDeleted: false });
    await resolveConflict(b, 'vehicles/v1', 'remote');
    expect((await get(b, 'vehicles', 'v1'))?.deleted).toBe(true);
    expect((await synchronize(b, remote, 'B')).conflicts).toBe(0);
  });

  it('Betriebstag-Konflikt: lokale Partie bleibt, Dropbox-Partie wird Konfliktkopie mit ihren Aufträgen', async () => {
    const session = (status: string, revision: number, placements: string) =>
      vehicle('s1', '', revision, { status, layoutName: 'Bahnhof', placements, kind: undefined });
    await put(a, 'sessions', session('active', 1, 'start'));
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    await put(a, 'sessions', session('active', 2, 'nach A'));
    await put(a, 'orders', vehicle('oA', '', 1, { sessionId: 's1', kind: undefined }));
    await put(a, 'history', {
      id: 'hA',
      sessionId: 's1',
      sequence: 2,
      action: 'orderCompleted',
      at: 'x',
      summary: 'A',
    });
    await put(b, 'sessions', session('active', 2, 'nach B'));
    await synchronize(a, remote, 'A');
    const result = await synchronize(b, remote, 'B');
    expect(result.conflictCopies).toBe(1);
    expect((await get(b, 'sessions', 's1'))?.placements).toBe('nach B');
    const sessionsB = (await b.sessions.toArray()) as unknown as Record<string, unknown>[];
    const copy = sessionsB.find((s) => s.id !== 's1');
    expect(copy).toMatchObject({
      status: 'ended',
      placements: 'nach A',
      layoutName: 'Bahnhof (Konfliktkopie)',
    });
    const ordersB = (await b.orders.toArray()) as unknown as Record<string, unknown>[];
    expect(ordersB.find((o) => o.sessionId === copy?.id && !o.deleted)).toBeDefined();
    expect(ordersB.find((o) => o.id === 'oA')?.deleted).toBe(true);
    // A übernimmt die weitergeführte Partie von B; A's Aufträge hängen nicht mehr daran.
    await synchronize(a, remote, 'A');
    expect((await get(a, 'sessions', 's1'))?.placements).toBe('nach B');
    expect((await get(a, 'orders', 'oA'))?.deleted).toBe(true);
    expect((await get(a, 'history', 'hA'))?.deleted).toBe(true);
    expect((await a.sessions.toArray()).length).toBe(2);
  });

  it('wiederholt bei gleichzeitigem Commit eines anderen Geräts', async () => {
    await put(b, 'vehicles', vehicle('v2', 'Von B'));
    await put(a, 'vehicles', vehicle('v1', 'Von A'));
    remote.beforeManifestUpload = () => {
      void synchronize(b, remote, 'B');
    };
    // Das Hook-Sync von B läuft asynchron; danach muss A erneut lesen und zusammenführen.
    await synchronize(b, remote, 'B');
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    expect((await get(b, 'vehicles', 'v1'))?.name).toBe('Von A');
    expect((await get(a, 'vehicles', 'v2'))?.name).toBe('Von B');
  });

  it('Manifest-Konflikt: veraltete Revision wird neu gelesen statt überschrieben', async () => {
    await put(a, 'vehicles', vehicle('v1', 'A'));
    await synchronize(a, remote, 'A');
    await put(a, 'vehicles', vehicle('v3', 'A2'));
    remote.beforeManifestUpload = () => {
      const manifest = remote.files.get(manifestPath);
      if (manifest) remote.files.set(manifestPath, { ...manifest, rev: 'fremd' });
    };
    const result = await synchronize(a, remote, 'A');
    expect(result.pushed).toBe(1);
    expect(
      JSON.parse(remote.files.get(manifestPath)?.content ?? '{}').entries['vehicles/v3'],
    ).toBeDefined();
  });

  it('Netzwerkabbruch: Fehler, keine lokalen Verluste, späterer Abgleich holt nach', async () => {
    await put(a, 'vehicles', vehicle('v1', 'Offline'));
    remote.failUploads = true;
    await expect(synchronize(a, remote, 'A')).rejects.toThrow(/Netzwerkfehler/);
    expect((await get(a, 'vehicles', 'v1'))?.name).toBe('Offline');
    remote.failUploads = false;
    expect((await synchronize(a, remote, 'A')).pushed).toBe(1);
  });

  it('gleicht Bilder nach Hash ab und prüft sie', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const blob = new Blob([bytes], { type: 'image/png' });
    const id = await sha256Hex(blob);
    await a.assets.put({ id, blob, mimeType: 'image/png', size: blob.size, createdAt: 'x' });
    await synchronize(a, remote, 'A');
    await synchronize(b, remote, 'B');
    const asset = await b.assets.get(id);
    expect(asset?.size).toBe(12);
  });
});
