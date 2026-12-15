// Standortkarten wie am realen Spieltisch: je Standort so viele Karten wie Stellplätze.
import { describe, expect, it } from 'vitest';
import { createRng, drawOrder } from '../src/domain/random';
import { locationCardCounts } from '../src/domain/setup/positions';
import { closeLocations } from '../src/domain/track/locations';
import { createContext } from '../src/generator/orders';
import { vehicle } from './fixtures/setupLayout';
import { shuntingLayout, system } from './fixtures/shuntingLayout';

describe('Kartenstapel', () => {
  it('zieht proportional zur Kartenzahl, ohne Zurücklegen, ohne Einträge ohne Karte', () => {
    const cards: Record<string, number> = { gross: 5, klein: 1, ohne: 0 };
    let grossFirst = 0;
    const runs = 3000;
    for (let seed = 1; seed <= runs; seed++) {
      const order = drawOrder(createRng(seed), Object.keys(cards), (id) => cards[id] ?? 0);
      expect([...order].sort()).toEqual(['gross', 'klein']);
      if (order[0] === 'gross') grossFirst++;
    }
    // Erwartung 5/6 ≈ 0,833.
    expect(grossFirst / runs).toBeGreaterThan(0.8);
    expect(grossFirst / runs).toBeLessThan(0.87);
  });

  it('ist deterministisch je Seed', () => {
    const items = ['a', 'b', 'c', 'd'];
    const weight = (id: string) => items.indexOf(id) + 1;
    expect(drawOrder(createRng(9), items, weight)).toEqual(drawOrder(createRng(9), items, weight));
  });
});

describe('Standortkarten je Standort', () => {
  const { content } = shuntingLayout(2, 3);
  const vehicles = [vehicle('L', 'locomotive', 110), vehicle('W1', 'wagon', 100)];

  it('entsprechen den Stellplätzen (Nutzlänge ÷ Positionslänge)', () => {
    // Gleise mit 3 Geraden: Positionslänge (110 + 100) ÷ 2 = 105 mm: 642 ÷ 105 = 6 Stellplätze.
    expect(locationCardCounts(content, system, vehicles)).toEqual(
      new Map([
        ['G1', 6],
        ['G2', 6],
      ]),
    );
    // Längeres Fahrzeug, weniger Stellplätze, weniger Karten.
    const long = [...vehicles, vehicle('W2', 'wagon', 200)];
    expect(locationCardCounts(content, system, long).get('G1')).toBe(4);
  });

  it('stehen dem Generator zur Verfügung; abgewählte Standorte sind kein Ziehziel', () => {
    const closed = closeLocations(content, ['G2']);
    const created = createContext({
      content: closed,
      system,
      vehicles,
      locomotives: [{ vehicleId: 'L', traitId: '' }],
      placements: [
        { vehicleId: 'L', locationId: 'G1', slotId: '', offsetMm: 0 },
        { vehicleId: 'W1', locationId: 'G1', slotId: '', offsetMm: 110 },
      ],
      stateRevision: 1,
    });
    if (created.status !== 'ok') throw new Error(created.message);
    expect(created.context.locationCards.get('G1')).toBe(6);
    expect(created.context.locationIds).toEqual(['G1']);
  });
});
