import { describe, expect, it } from 'vitest';
import { createRng, parseD10, rollD10 } from '../src/domain/random';
import { checkPlacements } from '../src/domain/session/setupCheck';
import { generateSetup, placeInLocation, type SetupInput } from '../src/generator/setup';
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
        const isLoco = placement.vehicleId.startsWith('lok');
        // LB erlaubt nur Wagen, LL nur Loks.
        if (placement.locationId === 'LB') expect(isLoco).toBe(false);
        if (placement.locationId === 'LL') expect(isLoco).toBe(true);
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

  it('meldet keine Aufstellung, wenn die Wagen zwar in Summe, aber nicht je Gleis passen', () => {
    const long = Array.from({ length: 8 }, (_, i) => vehicle(`lang-${i}`, 'wagon', 300, 4));
    const result = generateSetup(input({ wagons: long, wagonCount: 3, maxAttempts: 20 }));
    expect(result.status).toBe('noFit');
  });
});

describe('Platzierung im Standort', () => {
  const a = vehicle('a', 'wagon', 150);
  const b = vehicle('b', 'wagon', 150);

  it('stellt lückenlos am Prellbock an, ohne Überlappung', () => {
    const placed = placeInLocation(createRng(1), 'L', [a, b], { usableMm: 454, farEnd: 'buffer' });
    expect(placed.map((p) => p.vehicleId).sort()).toEqual(['a', 'b']);
    expect(placed.map((p) => p.offsetMm).sort((x, y) => x - y)).toEqual([154, 304]);
    expect(placed.every((p) => p.slotId === '' && p.locationId === 'L')).toBe(true);
  });

  it('beginnt bei offenem Ende an der Zufahrt', () => {
    const placed = placeInLocation(createRng(1), 'L', [a, b], { usableMm: 454, farEnd: 'open' });
    expect(placed.map((p) => p.offsetMm).sort((x, y) => x - y)).toEqual([0, 150]);
  });
});

describe('Erlaubte Fahrzeugarten', () => {
  it('stellt keine Loks auf Standorte, die nur Wagen erlauben', () => {
    const content = setupLayout();
    const only = {
      ...content,
      locations: content.locations.map((l) =>
        l.id === 'LL'
          ? { ...l, allowLocomotives: false }
          : { ...l, allowLocomotives: l.id === 'LA' },
      ),
    };
    for (let seed = 1; seed <= 50; seed++) {
      const result = generateSetup(input({ seed, content: only }));
      if (result.status !== 'ok') continue;
      for (const p of result.setup.placements.filter((x) => x.vehicleId.startsWith('lok')))
        expect(p.locationId).toBe('LA');
    }
  });

  it('meldet fehlende Länge, wenn kein Standort Loks erlaubt', () => {
    const content = setupLayout();
    const none = {
      ...content,
      locations: content.locations.map((l) => ({ ...l, allowLocomotives: false })),
    };
    const result = generateSetup(input({ content: none }));
    expect(result.status).toBe('insufficient');
  });
});

describe('Testanlage', () => {
  it('ist fehlerfrei und damit freigebbar', async () => {
    const { validateLayout } = await import('../src/domain/track/validation');
    const result = validateLayout(setupLayout(), system);
    expect(result.issues.filter((entry) => entry.severity === 'error')).toEqual([]);
  });
});
