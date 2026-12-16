import { describe, expect, it } from 'vitest';
import { frequencyWeights, normalizeFrequencies, weightedOrder } from '../src/domain/frequency';
import { createRng } from '../src/domain/random';
import { drawTraits, traitPool, weightedTraits } from '../src/domain/setup/positions';
import type { SessionTrait } from '../src/domain/session/session';

const trait = (id: string, type: string): SessionTrait => ({
  id,
  name: id,
  type,
  originalText: '',
});
const traits = [trait('p1', 'Positiv'), trait('p2', 'Positiv'), trait('n1', 'Negativ')];
const both = { bonusTraits: true, malusTraits: true };

describe('Häufigkeiten', () => {
  it('Gewichte aus 0, selten 1, normal 2, häufig 4', () => {
    expect(frequencyWeights).toEqual({ off: 0, rare: 1, normal: 2, often: 4 });
  });

  it('gewichtete Reihenfolge ohne Zurücklegen; Gewicht 0 fällt heraus', () => {
    const rng = createRng(11);
    let first = 0;
    for (let i = 0; i < 4000; i++) {
      const order = weightedOrder(rng, ['a', 'b', 'c'], (x) => ({ a: 4, b: 1, c: 0 })[x] ?? 0);
      expect(order).toHaveLength(2);
      if (order[0] === 'a') first += 1;
    }
    expect(first / 4000).toBeGreaterThan(0.75);
    expect(first / 4000).toBeLessThan(0.85);
  });

  it('gespeicherte Werte: Unbekanntes fällt auf die Vorgabe zurück', () => {
    expect(normalizeFrequencies({ a: 'often', b: 'x' }, ['a', 'b'], () => 'normal')).toEqual({
      a: 'often',
      b: 'normal',
    });
  });
});

describe('Lokeigenschaften nach Häufigkeit', () => {
  it('ausgeschaltete Eigenschaften sind nicht im Vorrat und werden nie gezogen', () => {
    const frequencies = { p1: 'off' as const };
    expect(traitPool(traits, both, frequencies).map((t) => t.id)).toEqual(['p2', 'n1']);
    for (let seed = 1; seed < 50; seed++) {
      const drawn = drawTraits(createRng(seed), ['L1', 'L2', 'L3'], traits, both, frequencies);
      expect(drawn.map((d) => d.traitId)).not.toContain('p1');
    }
  });

  it('Bonus/Malus-Schalter gelten weiterhin', () => {
    expect(traitPool(traits, { bonusTraits: false, malusTraits: true }).map((t) => t.id)).toEqual([
      'n1',
    ]);
  });

  it('häufig kommt öfter zuerst als selten', () => {
    const frequencies = { p1: 'often' as const, p2: 'rare' as const, n1: 'off' as const };
    const rng = createRng(5);
    let often = 0;
    for (let i = 0; i < 4000; i++) {
      if (weightedTraits(rng, traits, frequencies)[0]?.id === 'p1') often += 1;
    }
    expect(often / 4000).toBeGreaterThan(0.75);
  });
});
