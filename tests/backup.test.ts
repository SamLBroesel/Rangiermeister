import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/storage/assets';
import {
  applyImport,
  BackupError,
  exportBackup,
  parseBackup,
  previewImport,
  type BackupFile,
} from '../src/storage/backup';
import { openDatabase, type RangiermeisterDatabase } from '../src/storage/db';

let source: RangiermeisterDatabase;
let target: RangiermeisterDatabase;
const names: string[] = [];
const open = () => {
  const name = `backup-${crypto.randomUUID()}`;
  names.push(name);
  return openDatabase(name);
};

beforeEach(() => {
  source = open();
  target = open();
});
afterEach(async () => {
  source.close();
  target.close();
  for (const name of names.splice(0)) await openDatabase(name).delete();
});

const row = (id: string, revision: number, extra: Record<string, unknown> = {}) => ({
  id,
  schemaVersion: 1,
  revision,
  updatedAt: `2026-12-11T10:00:0${revision}.000Z`,
  createdAt: '2026-12-11T10:00:00.000Z',
  deleted: false,
  ...extra,
});

const asFile = (backup: unknown) =>
  new Blob([JSON.stringify(backup)], { type: 'application/json' });
const clock = () => '2026-12-11T12:00:00.000Z';

async function png(): Promise<{ id: string; blob: Blob }> {
  const blob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9])], {
    type: 'image/png',
  });
  return { id: await sha256Hex(blob), blob };
}

describe('Export und Import', () => {
  it('Rundreise: alle Tabellen und Bilder, auch Tombstones', async () => {
    const image = await png();
    await source.table('vehicles').put(row('v1', 1, { name: 'Lok' }));
    await source.table('layouts').put(row('l1', 2, { name: 'Bahnhof', deleted: true }));
    await source.history.put({
      id: 'h1',
      sessionId: 's',
      sequence: 1,
      action: 'setupConfirmed',
      stateRevision: 1,
      at: 'x',
      summary: 'ok',
    });
    await source.assets.put({
      id: image.id,
      blob: image.blob,
      mimeType: 'image/png',
      size: 9,
      createdAt: 'x',
    });
    const backup = await exportBackup(source, '1.0.0', clock);
    expect(backup).toMatchObject({
      format: 'rangiermeister-backup',
      version: 1,
      appVersion: '1.0.0',
    });
    const parsed = await parseBackup(asFile(backup));
    const preview = await previewImport(target, parsed);
    expect(preview.tables.find((t) => t.table === 'vehicles')?.added).toBe(1);
    expect(preview.assets.added).toBe(1);
    await applyImport(target, parsed, 'merge');
    expect(await target.table('vehicles').get('v1')).toEqual(row('v1', 1, { name: 'Lok' }));
    expect((await target.table('layouts').get('l1'))?.deleted).toBe(true);
    expect((await target.history.get('h1'))?.summary).toBe('ok');
    expect((await target.assets.get(image.id))?.size).toBe(9);
  });

  it('Zusammenführen nach Revision; Betriebstag-Konflikt wird Kopie, nie gemischt', async () => {
    await target.table('vehicles').put(row('v1', 3, { name: 'lokal neuer' }));
    await target.table('vehicles').put(row('v2', 1, { name: 'alt' }));
    await target
      .table('sessions')
      .put(row('s1', 2, { status: 'active', layoutName: 'Bahnhof', placements: 'lokal' }));
    await source.table('vehicles').put(row('v1', 2, { name: 'Datei älter' }));
    await source.table('vehicles').put(row('v2', 2, { name: 'Datei neuer' }));
    await source
      .table('sessions')
      .put(row('s1', 2, { status: 'active', layoutName: 'Bahnhof', placements: 'datei' }));
    await source.table('orders').put(row('o1', 1, { sessionId: 's1' }));
    const backup = await parseBackup(asFile(await exportBackup(source, '1', clock)));
    const preview = await previewImport(target, backup);
    expect(preview.conflictSessions).toEqual(['Bahnhof']);
    const result = await applyImport(target, backup, 'merge', clock);
    expect(result.conflictCopies).toBe(1);
    expect((await target.table('vehicles').get('v1'))?.name).toBe('lokal neuer');
    expect((await target.table('vehicles').get('v2'))?.name).toBe('Datei neuer');
    expect((await target.table('sessions').get('s1'))?.placements).toBe('lokal');
    const sessions = await target.sessions.toArray();
    const copy = sessions.find((s) => s.id !== 's1') as unknown as Record<string, unknown>;
    expect(copy).toMatchObject({
      status: 'ended',
      layoutName: 'Bahnhof (Konfliktkopie)',
      placements: 'datei',
    });
    expect(sessions.filter((s) => s.status === 'active')).toHaveLength(1);
  });

  it('Ersetzen löscht lokale Daten', async () => {
    await target.table('vehicles').put(row('alt', 1));
    await source.table('vehicles').put(row('neu', 1));
    const backup = await parseBackup(asFile(await exportBackup(source, '1', clock)));
    await applyImport(target, backup, 'replace');
    expect(await target.table('vehicles').get('alt')).toBeUndefined();
    expect(await target.table('vehicles').get('neu')).toBeDefined();
  });

  it('lehnt ungültige, neuere und beschädigte Dateien ab', async () => {
    await expect(parseBackup(new Blob(['kein json']))).rejects.toThrow(/kein gültiges JSON/);
    await expect(parseBackup(asFile({ format: 'anderes' }))).rejects.toBeInstanceOf(BackupError);
    const backup = await exportBackup(source, '1', clock);
    await expect(parseBackup(asFile({ ...backup, version: 99 }))).rejects.toThrow(
      /neueren App-Version/,
    );
    const image = await png();
    const broken: BackupFile = {
      ...backup,
      assets: [
        {
          id: image.id,
          mimeType: 'image/png',
          size: 9,
          createdAt: 'x',
          dataBase64: btoa('GIF89a----'),
        },
      ],
    };
    await expect(parseBackup(asFile(broken))).rejects.toThrow(/PNG-, JPEG- oder WebP|Prüfsumme/);
    const badRow = { ...backup, data: { ...backup.data, vehicles: [{ id: 'x' }] } };
    await expect(parseBackup(asFile(badRow))).rejects.toThrow(
      /Keine gültige Rangiermeister-Sicherung/,
    );
  });
});
