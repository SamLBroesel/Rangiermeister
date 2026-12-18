import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emptyVehicle, vehicleDataOf, vehicleFromTemplate } from '../src/domain/fleet/vehicle';
import { emptyContent } from '../src/domain/track/layout';
import { addPiece } from '../src/domain/track/placement';
import { exampleLayouts } from '../src/library/exampleLayouts';
import { requireTrackSystem } from '../src/library/trackSystems';
import { libraryTemplates } from '../src/library/vehicleLibrary';
import { AssetError } from '../src/storage/assets';
import { openDatabase, type RangiermeisterDatabase } from '../src/storage/db';
import { ConcurrentEditError, ReleaseError, Repository } from '../src/storage/repository';

const system = requireTrackSystem('maerklin-c');
let db: RangiermeisterDatabase;
let repo: Repository;
let tick = 0;

beforeEach(() => {
  tick = 0;
  db = openDatabase(`test-${crypto.randomUUID()}`);
  repo = new Repository(db, () => new Date(Date.UTC(2026, 11, 11, 10, 0, tick++)).toISOString());
});

afterEach(async () => {
  await db.delete();
});

function closedLoop() {
  let content = addPiece(
    emptyContent('Abstellgleis', { width: 1000, height: 400 }),
    system,
    '24188',
    {
      pose: { x: 200, y: 200, rotationDeg: 0 },
    },
  ).content;
  content = addPiece(content, system, '24977', {
    attachTo: { pieceId: 'G01', portId: 'A' },
  }).content;
  return addPiece(content, system, '24977', { attachTo: { pieceId: 'G01', portId: 'B' } }).content;
}

describe('Anlagen speichern', () => {
  it('legt eine Anlage an, speichert Änderungen als neue Revision und liest sie wieder', async () => {
    const created = await repo.createLayout(
      emptyContent('Neu', { width: 1200, height: 600 }),
      'maerklin-c',
      { kind: 'new' },
    );
    expect(created.revision).toBe(1);
    const saved = await repo.saveLayoutContent(created.id, closedLoop(), 1);
    expect(saved.revision).toBe(2);
    const reloaded = await repo.getLayout(created.id);
    expect(reloaded?.pieces).toHaveLength(3);
    expect(reloaded?.status).toBe('draft');
  });

  it('erkennt gleichzeitige Bearbeitung statt sie zu überschreiben', async () => {
    const created = await repo.createLayout(closedLoop(), 'maerklin-c', { kind: 'new' });
    await repo.saveLayoutContent(created.id, closedLoop(), 1);
    await expect(repo.saveLayoutContent(created.id, closedLoop(), 1)).rejects.toBeInstanceOf(
      ConcurrentEditError,
    );
  });

  it('gibt nur fehlerfreie Anlagen frei; jede Änderung setzt die Freigabe zurück', async () => {
    const empty = await repo.createLayout(
      emptyContent('Leer', { width: 100, height: 100 }),
      'maerklin-c',
      { kind: 'new' },
    );
    await expect(repo.releaseLayout(empty.id, 1, system)).rejects.toBeInstanceOf(ReleaseError);
    const valid = await repo.createLayout(closedLoop(), 'maerklin-c', { kind: 'new' });
    const released = await repo.releaseLayout(valid.id, 1, system);
    expect(released.status).toBe('released');
    const edited = await repo.saveLayoutContent(valid.id, closedLoop(), released.revision);
    expect(edited.status).toBe('draft');
  });

  it('gibt eine Timesaver-Kopie seit der Prüfung der DKW 24624 frei; das Original bleibt unverändert', async () => {
    const example = exampleLayouts()[0]!;
    const copy = await repo.createLayout(example.content, example.trackSystemId, {
      kind: 'copy',
      sourceId: example.id,
      sourceName: example.content.name,
    });
    const released = await repo.releaseLayout(copy.id, 1, system);
    expect(released.status).toBe('released');
    expect(exampleLayouts()[0]!.content.pieces).toHaveLength(54);
  });

  it('löscht als Tombstone und blendet gelöschte Anlagen aus', async () => {
    const created = await repo.createLayout(closedLoop(), 'maerklin-c', { kind: 'new' });
    await repo.deleteLayout(created.id);
    expect(await repo.listLayouts()).toEqual([]);
    const raw = await db.layouts.get(created.id);
    expect(raw?.deleted).toBe(true);
    expect(raw?.revision).toBe(2);
  });
});

describe('Fuhrpark speichern', () => {
  it('übernimmt ein Bibliotheksfahrzeug mit allen Daten der Fahrzeugdatenbank und prüft Eingaben', async () => {
    const template = libraryTemplates.find((entry) => entry.id === 'br362-db')!;
    const vehicle = await repo.createVehicle(vehicleFromTemplate(template), template.id);
    expect(vehicle).toMatchObject({
      kind: 'locomotive',
      name: 'BR 362',
      number: '362 614',
      operator: 'DB',
      manufacturer: 'ESU',
      articleNumber: '31742',
      axles: 3,
      measuredLengthMm: 121,
      coupling: 'digital',
      sound: true,
      smoke: true,
      light: true,
      available: true,
      templateId: 'br362-db',
    });
    expect(vehicle.image).toEqual({ kind: 'library', path: 'data/vehicles/BR362 DB.png' });
    // Eine Vorlage ohne Datensatz (eigene Vorlage) übernimmt die Länge nicht.
    const { vehicle: _full, ...withoutData } = template;
    void _full;
    const own = vehicleFromTemplate(withoutData);
    expect(own.measuredLengthMm).toBeNull();
    const updated = await repo.updateVehicle(
      vehicle.id,
      { ...vehicleDataOf(vehicle), measuredLengthMm: 142, available: false },
      1,
    );
    expect(updated.measuredLengthMm).toBe(142);
    expect(updated.available).toBe(false);
    await expect(
      repo.updateVehicle(vehicle.id, { ...vehicleDataOf(vehicle), measuredLengthMm: 142.5 }, 2),
    ).rejects.toThrow(/ganzzahlig/);
    await expect(repo.createVehicle({ ...emptyVehicle('wagon'), name: ' ' }, null)).rejects.toThrow(
      /Bezeichnung/,
    );
  });

  it('listet nach Art getrennt und ohne gelöschte Fahrzeuge', async () => {
    const lok = await repo.createVehicle({ ...emptyVehicle('locomotive'), name: 'BR 80' }, null);
    await repo.createVehicle({ ...emptyVehicle('wagon'), name: 'Kohlewagen' }, null);
    expect((await repo.listVehicles('locomotive')).map((vehicle) => vehicle.name)).toEqual([
      'BR 80',
    ]);
    await repo.deleteVehicle(lok.id);
    expect((await repo.listVehicles()).map((vehicle) => vehicle.name)).toEqual(['Kohlewagen']);
  });
});

describe('Bilder', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  it('speichert Bilder inhaltsadressiert und nur einmal', async () => {
    const first = await repo.putImage(new Blob([png], { type: 'image/png' }));
    const second = await repo.putImage(new Blob([png], { type: 'image/png' }));
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(second).toBe(first);
    expect(await db.assets.count()).toBe(1);
  });

  it('weist SVG, falsche Signaturen und zu große Dateien ab', async () => {
    await expect(
      repo.putImage(new Blob(['<svg/>'], { type: 'image/svg+xml' })),
    ).rejects.toBeInstanceOf(AssetError);
    await expect(
      repo.putImage(new Blob(['kein bild'], { type: 'image/png' })),
    ).rejects.toBeInstanceOf(AssetError);
    const big = new Blob([png, new Uint8Array(9 * 1024 * 1024)], { type: 'image/png' });
    await expect(repo.putImage(big)).rejects.toThrow(/größer/);
  });
});
