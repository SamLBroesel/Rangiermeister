import { describe, expect, it } from 'vitest';
import { createRng, parseD10, rollD10 } from '../src/domain/random';
import { checkPlacements } from '../src/domain/session/setupCheck';
import {
  drawWagons,
  generateSetup,
  placeInLocation,
  type SetupInput,
} from '../src/generator/setup';
import { setupLayout, system, traits, vehicle } from './fixtures/setupLayout';

const wagons = [
  ...Array.from({ length: 4 }, (_, i) => vehicle(`w2-${i}`, 'wagon', 100, 2)),
  ...Array.from({ length: 4 }, (_, i) => vehicle(`w4-${i}`, 'wagon', 105, 4)),
];
const locomotives = [
  vehicle('lok-1', 'locomotive', 110),
  vehicle('lok-2', 'locomotive', 120),
  vehicle('lok-3', 'locomotive', 95),
];

function input(overrides: Partial<SetupInput> = {}): SetupInput {
  return {
    content: setupLayout(),
    system,
    locomotives,
    wagons,
    traits,
    locomotiveCount: 2,
    wagonCount: 6,
    twoAxleShare: 0.6,
    seed: 42,
    ...overrides,
  };
}

describe('W10', () => {
  it('liefert 1 bis 10 und wertet eine eingegebene 0 als 10', () => {
    const rng = createRng(7);
    const rolls = new Set(Array.from({ length: 500 }, () => rollD10(rng)));
    expect([...rolls].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(parseD10('0')).toBe(10);
    expect(parseD10('10')).toBe(10);
    expect(parseD10(' 3 ')).toBe(3);
    expect(parseD10('11')).toBeNull();
    expect(parseD10('x')).toBeNull();
  });
});

describe('Aufstellung', () => {
  it('ist deterministisch je Seed', () => {
    expect(generateSetup(input())).toEqual(generateSetup(input()));
    expect(generateSetup(input({ seed: 43 }))).not.toEqual(generateSetup(input()));
  });

  it('erzeugt über viele Seeds nur gültige Aufstellungen', () => {
    const content = setupLayout();
    const all = [...wagons, ...locomotives];
    for (let seed = 1; seed <= 200; seed++) {
      const result = generateSetup(input({ seed, content }));
      expect(result.status).toBe('ok');
      if (result.status !== 'ok') continue;
      const { setup } = result;
      expect(checkPlacements(content, system, all, setup.placements, setup.locomotives)).toEqual(
        [],
      );
      expect(setup.placements.filter((p) => p.vehicleId.startsWith('w'))).toHaveLength(6);
      expect(setup.locomotives).toHaveLength(2);
      for (const placement of setup.placements) {
        const slot = content.slots.find((candidate) => candidate.id === placement.slotId)!;
        expect(slot.role).toBe(placement.vehicleId.startsWith('lok') ? 'locomotive' : 'wagon');
      }
    }
  });

  it('bietet bei zu wenigen Plätzen oder Fahrzeugen die mögliche Zahl ausdrücklich an', () => {
    const tooMany = generateSetup(input({ wagonCount: 9 }));
    expect(tooMany.status).toBe('insufficient');
    if (tooMany.status === 'insufficient') {
      expect(tooMany.capacity.maxWagons).toBe(8);
      expect(tooMany.problems[0]).toContain('möglich sind 8');
    }
    const locos = generateSetup(input({ locomotiveCount: 4 }));
    expect(locos.status).toBe('insufficient');
    if (locos.status === 'insufficient') expect(locos.capacity.maxLocomotives).toBe(3);
  });

  it('meldet keine Aufstellung, wenn die Wagen nicht in die Nutzlängen passen', () => {
    const long = Array.from({ length: 8 }, (_, i) => vehicle(`lang-${i}`, 'wagon', 240, 4));
    const result = generateSetup(input({ wagons: long, wagonCount: 5, maxAttempts: 20 }));
    expect(result.status).toBe('noFit');
  });
});

describe('Wagenauswahl nach Achszahl', () => {
  it('zieht nur Zweiachser bei Anteil 1 und weicht bei leerer Kategorie aus', () => {
    const rng = createRng(1);
    expect(drawWagons(rng, wagons, 4, 1).every((wagon) => wagon.axles === 2)).toBe(true);
    const drawn = drawWagons(rng, wagons, 6, 1);
    expect(drawn.filter((wagon) => wagon.axles === 2)).toHaveLength(4);
    expect(new Set(drawn.map((wagon) => wagon.id)).size).toBe(6);
  });
});

describe('Platzierung im Standort', () => {
  const slot = (id: string, offsetMm: number, index: number) => ({
    id,
    locationId: 'L',
    index,
    offsetMm,
    role: 'wagon' as const,
  });

  it('stellt an die Stellplätze, solange es passt', () => {
    const placed = placeInLocation(
      [
        { vehicle: vehicle('a', 'wagon', 150), slot: slot('s1', 0, 1) },
        { vehicle: vehicle('b', 'wagon', 150), slot: slot('s2', 100, 2) },
      ],
      { usableMm: 454, farEnd: 'buffer' },
    );
    expect(placed).toEqual({
      compacted: false,
      placements: [
        { vehicleId: 'a', locationId: 'L', slotId: 's1', offsetMm: 0 },
        { vehicleId: 'b', locationId: 'L', slotId: 's2', offsetMm: 150 },
      ],
    });
  });

  it('schließt Lücken unter Erhalt der Reihenfolge, sonst null', () => {
    const entries = [
      { vehicle: vehicle('b', 'wagon', 150), slot: slot('s2', 350, 2) },
      { vehicle: vehicle('a', 'wagon', 150), slot: slot('s1', 0, 1) },
    ];
    const placed = placeInLocation(entries, { usableMm: 454, farEnd: 'buffer' });
    expect(placed?.compacted).toBe(true);
    expect(placed?.placements.map((p) => [p.vehicleId, p.offsetMm])).toEqual([
      ['a', 154],
      ['b', 304],
    ]);
    expect(placeInLocation(entries, { usableMm: 299, farEnd: 'open' })).toBeNull();
  });
});

describe('Testanlage', () => {
  it('ist fehlerfrei und damit freigebbar', async () => {
    const { validateLayout } = await import('../src/domain/track/validation');
    const result = validateLayout(setupLayout(), system);
    expect(result.issues.filter((entry) => entry.severity === 'error')).toEqual([]);
  });
});
