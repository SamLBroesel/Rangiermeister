import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRng } from '../src/domain/random';
import { checkPlacements, placementHints } from '../src/domain/session/setupCheck';
import {
  clearGrid,
  defaultSetupOptions,
  drawTraits,
  effectiveWagonTarget,
  fillGrid,
  gridFromPlacements,
  moveSlot,
  placedIds,
  placementsFromGrid,
  setSlot,
  targetRange,
  trappedLocoHints,
  trappedLocosIn,
  type SetupOptions,
} from '../src/domain/setup/positions';
import { locationPath, slotCenters } from '../src/domain/setup/planGeometry';
import type { Layout } from '../src/domain/track/layout';
import { generateSetup } from '../src/generator/setup';
import { openDatabase, type RangiermeisterDatabase } from '../src/storage/db';
import { GameRepository } from '../src/storage/game';
import { LayoutStateRepository } from '../src/storage/layoutStates';
import { ConcurrentEditError, Repository } from '../src/storage/repository';
import { SessionRepository } from '../src/storage/sessions';
import { setupLayout, system, traits, vehicle } from './fixtures/setupLayout';

const content = setupLayout();
const wagons = Array.from({ length: 8 }, (_, i) => vehicle(`w-${i}`, 'wagon', 100));
const locomotives = [
  vehicle('lok-1', 'locomotive', 110),
  vehicle('lok-2', 'locomotive', 120),
  vehicle('lok-3', 'locomotive', 95),
];
const all = [...wagons, ...locomotives];
const maxLen = 120;
const options = (patch: Partial<SetupOptions> = {}): SetupOptions => ({
  ...defaultSetupOptions,
  ...patch,
});

describe('Aufstellpositionen', () => {
  it('Positionen je Standort = Nutzlänge ÷ Positionslänge', () => {
    const { grid } = gridFromPlacements(content, system, [], maxLen);
    expect(grid.map((l) => [l.locationId, l.regularCount, l.slots.length])).toEqual([
      ['LA', 3, 3], // 454 mm
      ['LB', 3, 3],
      ['LL', 2, 2], // 265 mm
    ]);
  });

  it('Raster ↔ Placements: gültig, Lücken bleiben, Rundreise stabil', () => {
    let { grid } = gridFromPlacements(content, system, [], maxLen);
    grid = setSlot(grid, 'LA', 2, 'w-0');
    grid = setSlot(grid, 'LA', 0, 'lok-2');
    grid = setSlot(grid, 'LL', 1, 'lok-1');
    const placements = placementsFromGrid(grid, all, maxLen);
    expect(checkPlacements(content, system, all, placements)).toEqual([]);
    const back = gridFromPlacements(content, system, placements, maxLen).grid;
    expect(back.find((l) => l.locationId === 'LA')?.slots).toEqual(['lok-2', null, 'w-0']);
    expect(back.find((l) => l.locationId === 'LL')?.slots).toEqual([null, 'lok-1']);
  });

  it('Fahrzeug länger als die Position schiebt die folgenden weiter (keine Überlappung)', () => {
    // Positionslänge 105 mm (Mittel aus 110 und 100), Lok 110 mm vorne, dahinter Wagen.
    let { grid } = gridFromPlacements(content, system, [], 105);
    grid = setSlot(grid, 'LA', 0, 'lok-1');
    grid = setSlot(grid, 'LA', 1, 'w-0');
    grid = setSlot(grid, 'LA', 2, 'w-1');
    grid = setSlot(grid, 'LA', 3, 'w-2');
    const placements = placementsFromGrid(grid, all, 105);
    expect(checkPlacements(content, system, all, placements)).toEqual([]);
    const back = gridFromPlacements(content, system, placements, 105).grid;
    expect(back.find((l) => l.locationId === 'LA')?.slots).toEqual(['lok-1', 'w-0', 'w-1', 'w-2']);
  });

  it('ordnet dicht gepackte Zustände (Betriebstag) mit Zusatzpositionen zu', () => {
    const dense = ['w-0', 'w-1', 'w-2', 'w-3'].map((id, i) => ({
      vehicleId: id,
      locationId: 'LA',
      slotId: '',
      offsetMm: i * 100,
    }));
    const { grid, dropped } = gridFromPlacements(content, system, dense, maxLen);
    const la = grid.find((l) => l.locationId === 'LA');
    expect(la?.slots).toEqual(['w-0', 'w-1', 'w-2', 'w-3']);
    expect(la?.regularCount).toBe(3);
    expect(dropped).toEqual([]);
    const placements = placementsFromGrid(grid, all, maxLen);
    expect(checkPlacements(content, system, all, placements)).toEqual([]);
    expect(placements.map((p) => p.vehicleId)).toEqual(['w-0', 'w-1', 'w-2', 'w-3']);
    // Leeren entfernt die Zusatzposition wieder.
    expect(clearGrid(grid).find((l) => l.locationId === 'LA')?.slots).toEqual([null, null, null]);
  });

  it('meldet Fahrzeuge auf unbekannten Standorten statt sie still zu verwerfen', () => {
    const { dropped } = gridFromPlacements(
      content,
      system,
      [{ vehicleId: 'w-0', locationId: 'weg', slotId: '', offsetMm: 0 }],
      maxLen,
    );
    expect(dropped).toHaveLength(1);
  });

  it('jedes Fahrzeug nur einmal', () => {
    let { grid } = gridFromPlacements(content, system, [], maxLen);
    grid = setSlot(grid, 'LA', 0, 'w-0');
    expect(setSlot(grid, 'LB', 0, 'w-0')).toBe(grid);
  });

  it('Ziehen und Ablegen: auf freie Position setzen, auf belegter tauschen', () => {
    const { grid } = gridFromPlacements(content, system, [], maxLen);
    const [a, b] = grid;
    if (!a || !b || a.slots.length < 2 || b.slots.length < 1) throw new Error('Testanlage');
    let next = setSlot(grid, a.locationId, 0, 'w-0');
    next = setSlot(next, a.locationId, 1, 'w-1');
    const moved = moveSlot(
      next,
      { locationId: a.locationId, index: 0 },
      { locationId: b.locationId, index: 0 },
    );
    expect(moved.find((l) => l.locationId === a.locationId)?.slots[0]).toBeNull();
    expect(moved.find((l) => l.locationId === b.locationId)?.slots[0]).toBe('w-0');
    const swapped = moveSlot(
      next,
      { locationId: a.locationId, index: 0 },
      { locationId: a.locationId, index: 1 },
    );
    expect(swapped.find((l) => l.locationId === a.locationId)?.slots.slice(0, 2)).toEqual([
      'w-1',
      'w-0',
    ]);
    // Leere Ausgangsposition oder gleiches Ziel: unverändert.
    expect(
      moveSlot(
        next,
        { locationId: b.locationId, index: 0 },
        { locationId: a.locationId, index: 0 },
      ),
    ).toBe(next);
    expect(
      moveSlot(
        next,
        { locationId: a.locationId, index: 0 },
        { locationId: a.locationId, index: 0 },
      ),
    ).toBe(next);
    expect(placedIds(moved)).toEqual(placedIds(next));
  });

  it('zufälliges Ergänzen sperrt nie eine Lok ein (Wagen zwischen Lok und Zufahrt)', () => {
    const { grid } = gridFromPlacements(content, system, [], maxLen);
    const kindOf = (id: string) => all.find((entry) => entry.id === id)?.kind;
    for (let seed = 1; seed <= 60; seed++) {
      const result = fillGrid(createRng(seed), grid, all, options(), { locomotives: 2, wagons: 4 });
      expect(result.missingLocomotives + result.missingWagons).toBe(0);
      for (const location of result.grid) expect(trappedLocosIn(location, kindOf)).toEqual([]);
    }
    // Von Hand eingesperrt: Hinweis statt stiller Annahme.
    const stub = grid.find(
      (location) => location.farEnd !== 'continues' && location.slots.length >= 2,
    );
    if (!stub) throw new Error('Testanlage');
    let manual = setSlot(grid, stub.locationId, 0, 'w-0');
    manual = setSlot(manual, stub.locationId, 1, 'lok-1');
    expect(trappedLocoHints(manual, all)).toEqual([
      `${all.find((entry) => entry.id === 'lok-1')!.name} ist auf „${stub.name}“ eingesperrt: Zwischen ihr und der Zufahrt stehen Wagen.`,
    ]);
  });

  it('Schwierigkeitsgrad: 1 bis 80 % der Wagenpositionen der gewählten Standorte', () => {
    const { grid } = gridFromPlacements(content, system, [], maxLen);
    expect(targetRange(grid, options(), 8, 3)).toEqual({
      wagonMin: 1,
      wagonMax: 4, // 6 Wagenpositionen · 0,8
      locomotiveMax: 3,
    });
    expect(targetRange(grid, options({ disabledLocationIds: ['LB'] }), 8, 3).wagonMax).toBe(2);
    expect(targetRange(grid, options(), 1, 3).wagonMax).toBe(1);
    expect(
      effectiveWagonTarget(options({ wagonTarget: 99 }), targetRange(grid, options(), 8, 3)),
    ).toBe(4);
  });

  it('zufälliges Ergänzen: beachtet Art, Auswahl und Ziel, nimmt nichts weg', () => {
    for (let seed = 1; seed <= 100; seed++) {
      let { grid } = gridFromPlacements(content, system, [], maxLen);
      grid = setSlot(grid, 'LB', 0, 'lok-3'); // von Hand: Lok auf Wagengleis erlaubt
      const opts = options({ disabledVehicleIds: ['w-7'], disabledLocationIds: [] });
      const result = fillGrid(createRng(seed), grid, all, opts, { locomotives: 2, wagons: 4 });
      const ids = placedIds(result.grid);
      expect(ids.has('lok-3')).toBe(true);
      expect(ids.has('w-7')).toBe(false);
      expect([...ids].filter((id) => id.startsWith('lok')).length).toBe(2);
      expect([...ids].filter((id) => id.startsWith('w-')).length).toBe(4);
      for (const location of result.grid) {
        location.slots.forEach((id, index) => {
          if (!id || (location.locationId === 'LB' && index === 0)) return;
          if (id.startsWith('lok')) expect(location.allowsLocomotives).toBe(true);
          else expect(location.allowsWagons).toBe(true);
        });
      }
      const placements = placementsFromGrid(result.grid, all, maxLen);
      expect(checkPlacements(content, system, all, placements)).toEqual([]);
      expect(placementHints(content, all, placements)).toEqual([
        'lok-3 steht auf „Gleis B“, das sonst keine Loks vorsieht.',
      ]);
      // Ein zweites Ergänzen ändert nichts mehr.
      const again = fillGrid(createRng(seed + 1), result.grid, all, opts, {
        locomotives: 2,
        wagons: 4,
      });
      expect(again.addedLocomotives + again.addedWagons).toBe(0);
      expect(again.grid).toEqual(result.grid);
    }
  });

  it('meldet, wenn kein passender Platz mehr frei ist', () => {
    const { grid } = gridFromPlacements(content, system, [], maxLen);
    const result = fillGrid(
      createRng(1),
      grid,
      all,
      options({ disabledLocationIds: ['LA', 'LB'] }),
      {
        locomotives: 1,
        wagons: 2,
      },
    );
    expect(result.addedLocomotives).toBe(1);
    expect(result.missingWagons).toBe(2);
  });

  it('Positionen liegen auf der Mittellinie des Standorts', () => {
    const { grid } = gridFromPlacements(content, system, [], maxLen);
    const la = grid.find((l) => l.locationId === 'LA');
    const location = content.locations.find((l) => l.id === 'LA');
    const path = location && locationPath(content, system, location);
    expect(path && la).toBeTruthy();
    if (!path || !la) return;
    const centers = slotCenters(path, la, maxLen);
    expect(centers).toHaveLength(3);
    for (const center of centers) {
      expect(center.point.y).toBeCloseTo(100, 0); // Gleis A liegt waagrecht bei y = 100
      expect(Math.abs(center.angleDeg) % 180).toBeCloseTo(0, 0);
    }
  });
});

describe('Eigenschaften beim Start', () => {
  const mixed = [
    ...traits.slice(0, 2),
    { id: 'neg-1', name: 'Malus', type: 'Negativ', originalText: '' },
    { id: 'neg-2', name: 'Malus 2', type: 'Negativ', originalText: '' },
  ];

  it('lost je Lok eine eigene Eigenschaft aus den eingeschalteten Gruppen', () => {
    const result = drawTraits(createRng(3), ['lok-1', 'lok-2'], mixed, {
      bonusTraits: false,
      malusTraits: true,
      traitChance: 100,
    });
    expect(result.map((l) => l.traitId).sort()).toEqual(['neg-1', 'neg-2']);
  });

  it('ohne Gruppen fahren die Loks ohne Eigenschaft; reicht der Vorrat nicht, die übrigen auch', () => {
    const none = drawTraits(createRng(3), ['lok-1', 'lok-2'], mixed, {
      bonusTraits: false,
      malusTraits: false,
      traitChance: 100,
    });
    expect(none).toEqual([
      { vehicleId: 'lok-1', traitId: '' },
      { vehicleId: 'lok-2', traitId: '' },
    ]);
    const few = drawTraits(createRng(3), ['lok-1', 'lok-2', 'lok-3'], mixed, {
      bonusTraits: true,
      malusTraits: false,
      traitChance: 100,
    });
    expect(few.filter((l) => l.traitId).length).toBe(2);
    expect(new Set(few.map((l) => l.traitId).filter(Boolean)).size).toBe(2);
  });

  it('vergibt Eigenschaften mit der eingestellten Wahrscheinlichkeit', () => {
    const locos = Array.from({ length: 4 }, (_, i) => `lok-${i}`);
    const zero = drawTraits(createRng(5), locos, mixed, {
      bonusTraits: true,
      malusTraits: true,
      traitChance: 0,
    });
    expect(zero.every((l) => l.traitId === '')).toBe(true);
    let withTrait = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const drawn = drawTraits(createRng(seed), ['lok-1'], mixed, {
        bonusTraits: true,
        malusTraits: true,
        traitChance: 25,
      });
      if (drawn[0]?.traitId) withTrait += 1;
    }
    // 25 % von 400 = 100; großzügige Toleranz für den Zufall.
    expect(withTrait).toBeGreaterThan(60);
    expect(withTrait).toBeLessThan(140);
  });
});

describe('Zustand je Anlage', () => {
  let db: RangiermeisterDatabase;
  let name: string;
  let tick = 0;
  const clock = () => new Date(Date.UTC(2026, 11, 14, 10, 0, tick++)).toISOString();

  beforeEach(() => {
    name = `state-${crypto.randomUUID()}`;
    db = openDatabase(name);
  });
  afterEach(async () => {
    db.close();
    await openDatabase(name).delete();
  });

  async function released(): Promise<Layout> {
    const repo = new Repository(db, clock);
    const created = await repo.createLayout(setupLayout(), system.id, { kind: 'new' });
    return repo.releaseLayout(created.id, created.revision, system);
  }

  it('bestätigte Aufstellung und spätere Korrekturen werden zum Zustand der Anlage', async () => {
    const layout = await released();
    const sessions = new SessionRepository(db, clock);
    const states = new LayoutStateRepository(db, clock);
    const setup = generateSetup({
      content: layout,
      system,
      locomotives: locomotives.slice(0, 2),
      wagons: wagons.slice(0, 4),
      traits,
      locomotiveCount: 2,
      wagonCount: 4,
      seed: 5,
    });
    if (setup.status !== 'ok') throw new Error(setup.status);
    // Ohne Eigenschaften: leere IDs sind erlaubt.
    const noTraits = setup.setup.locomotives.map((l) => ({ ...l, traitId: '' }));
    const draft = await sessions.saveDraft({
      layoutId: layout.id,
      system,
      vehicles: all,
      traits,
      settings: { locomotiveCount: 2, wagonCount: 4, dieRoll: null },
      setup: { ...setup.setup, locomotives: noTraits },
    });
    expect(await states.getState(layout.id)).toBeUndefined(); // erst nach Bestätigung
    const active = await sessions.confirmSetup(draft.id, draft.revision);
    expect((await states.getState(layout.id))?.placements).toEqual(active.placements);
    expect((await states.getState(layout.id))?.sessionId).toBe(active.id);

    await expect(states.saveManual(layout.id, [], defaultSetupOptions, 1)).rejects.toThrow(
      /laufenden Betriebstags/,
    );
    const game = new GameRepository(db, clock);
    // Korrektur: Reihenfolge eines Standorts umdrehen (gleiche Fahrzeuge, gleicher Platz).
    const length = (id: string) => all.find((v) => v.id === id)?.lengthMm ?? 0;
    const target = active.placements.find(
      (p) => active.placements.filter((q) => q.locationId === p.locationId).length > 1,
    )?.locationId;
    const here = active.placements
      .filter((p) => p.locationId === target)
      .sort((x, y) => x.offsetMm - y.offsetMm);
    let offset = here[0]?.offsetMm ?? 0;
    const reversed = [...here].reverse().map((p) => {
      const next = { ...p, offsetMm: offset };
      offset += length(p.vehicleId);
      return next;
    });
    const moved = [...active.placements.filter((p) => p.locationId !== target), ...reversed];
    const corrected = await game.recordState(active.id, active.revision, moved, system);
    expect((await states.getState(layout.id))?.placements).toEqual(corrected.placements);

    const ended = await sessions.endSession(corrected.id, corrected.revision);
    expect(ended.status).toBe('ended');
    const state = await states.getState(layout.id);
    await expect(states.saveManual(layout.id, [], defaultSetupOptions, 0)).rejects.toBeInstanceOf(
      ConcurrentEditError,
    );
    const saved = await states.saveManual(
      layout.id,
      [],
      options({ wagonTarget: 3 }),
      state?.revision ?? null,
    );
    expect(saved).toMatchObject({ placements: [], sessionId: null, options: { wagonTarget: 3 } });
    await states.saveOptions(layout.id, options({ wagonTarget: 2 }));
    expect((await states.getState(layout.id))?.placements).toEqual([]);
    expect((await states.getState(layout.id))?.options.wagonTarget).toBe(2);
  });
});

describe('Positionslänge', () => {
  it('ist der Mittelwert aus längstem und zweitlängstem Fahrzeug', async () => {
    const { maxVehicleLength } = await import('../src/domain/setup/positions');
    expect(maxVehicleLength([])).toBe(0);
    expect(maxVehicleLength([vehicle('a', 'wagon', 100)])).toBe(100);
    expect(maxVehicleLength(all)).toBe(115); // (120 + 110) ÷ 2
  });
});
