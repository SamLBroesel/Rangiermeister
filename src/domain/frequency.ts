// Häufigkeitsstufen für Zufallsziehungen (Ereignisse, Lokeigenschaften): aus, selten, normal,
// häufig = relative Gewichte 0, 1, 2, 4. Gepflegt unter Einstellungen für alle Betriebstage.
import type { Rng } from './random';

export type Frequency = 'off' | 'rare' | 'normal' | 'often';

export const frequencies: readonly Frequency[] = ['off', 'rare', 'normal', 'often'];

export const frequencyLabels: Record<Frequency, string> = {
  off: 'aus',
  rare: 'selten',
  normal: 'normal',
  often: 'häufig',
};

/** Relative Gewichte: häufig bewusst doppelt so oft wie normal. */
export const frequencyWeights: Record<Frequency, number> = {
  off: 0,
  rare: 1,
  normal: 2,
  often: 4,
};

export function isFrequency(value: unknown): value is Frequency {
  return frequencies.includes(value as Frequency);
}

/**
 * Elemente in gewichteter Zufallsreihenfolge ohne Zurücklegen; Gewicht 0 („aus“) fällt heraus.
 * Das erste Element ist eine gewichtete Ziehung, das zweite eine aus dem Rest usw.
 */
export function weightedOrder<T>(
  rng: Rng,
  items: readonly T[],
  weightOf: (item: T) => number,
): T[] {
  let remaining = items.filter((item) => weightOf(item) > 0);
  const order: T[] = [];
  while (remaining.length > 0) {
    const total = remaining.reduce((sum, item) => sum + weightOf(item), 0);
    let roll = rng() * total;
    const pick =
      remaining.find((item) => (roll -= weightOf(item)) < 0) ?? remaining[remaining.length - 1];
    if (pick === undefined) break;
    order.push(pick);
    remaining = remaining.filter((item) => item !== pick);
  }
  return order;
}

/** Häufigkeiten je ID aus gespeichertem Wert; Unbekanntes fällt auf die Vorgabe zurück. */
export function normalizeFrequencies<K extends string>(
  raw: unknown,
  ids: readonly K[],
  fallback: (id: K) => Frequency,
): Record<K, Frequency> {
  const result = {} as Record<K, Frequency>;
  for (const id of ids) {
    const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[id] : undefined;
    result[id] = isFrequency(value) ? value : fallback(id);
  }
  return result;
}
