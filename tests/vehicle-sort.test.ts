import { describe, expect, it } from 'vitest';
import { sortVehicles } from '../src/domain/fleet/vehicle';

const v = (name: string, axles: number | null, measuredLengthMm: number | null) => ({
  name,
  axles,
  measuredLengthMm,
});
const names = (list: { name: string }[]) => list.map((entry) => entry.name);

describe('sortVehicles', () => {
  const list = [v('B', 4, 200), v('A', 2, null), v('C', 2, 100), v('D', null, 150)];

  it('lässt die Reihenfolge im Standard unverändert', () => {
    expect(names(sortVehicles(list, 'default'))).toEqual(['B', 'A', 'C', 'D']);
  });
  it('sortiert nach Länge, ohne Wert am Ende', () => {
    expect(names(sortVehicles(list, 'length-asc'))).toEqual(['C', 'D', 'B', 'A']);
    expect(names(sortVehicles(list, 'length-desc'))).toEqual(['B', 'D', 'C', 'A']);
  });
  it('sortiert nach Achsen, Gleichstand nach Name, ohne Wert am Ende', () => {
    expect(names(sortVehicles(list, 'axles-asc'))).toEqual(['A', 'C', 'B', 'D']);
    expect(names(sortVehicles(list, 'axles-desc'))).toEqual(['B', 'A', 'C', 'D']);
  });
});
