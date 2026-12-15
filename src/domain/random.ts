// Deterministischer Zufall: gleicher Seed → gleiche Aufstellung (Testbarkeit, Nachvollziehbarkeit).
export type Rng = () => number;

/** mulberry32: kleiner, schneller 32-Bit-Generator; für Spielzufall ausreichend, nicht kryptografisch. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] ?? 1;
}

/** Fester Seed aus einem Text (FNV-1a): gleiche Lage → gleiche Ziehung, kein Neuziehen per Neuladen. */
export function seedFrom(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash || 1;
}

export function randomInt(rng: Rng, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

/** Fisher-Yates auf einer Kopie. */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

/**
 * Reihenfolge wie beim Ziehen aus einem Kartenstapel, in dem jeder Eintrag so viele Karten hat wie
 * sein Gewicht: gezogen wird ohne Zurücklegen, gezählt wird die erste Karte jedes Eintrags.
 * Einträge mit Gewicht 0 haben keine Karte und fehlen im Ergebnis.
 */
export function drawOrder<T>(rng: Rng, items: readonly T[], weight: (item: T) => number): T[] {
  const deck = items.filter((item) => weight(item) > 0);
  const result: T[] = [];
  while (deck.length > 0) {
    const total = deck.reduce((sum, item) => sum + weight(item), 0);
    let ticket = randomInt(rng, total);
    const index = deck.findIndex((item) => (ticket -= weight(item)) < 0);
    const [picked] = deck.splice(index < 0 ? 0 : index, 1);
    result.push(picked as T);
  }
  return result;
}

/** Ziehen ohne Zurücklegen. */
export function sample<T>(rng: Rng, items: readonly T[], count: number): T[] {
  return shuffle(rng, items).slice(0, count);
}

/** Zehnseitiger Würfel: 1–10 (eine aufgedruckte 0 zählt als 10). */
export function rollD10(rng: Rng): number {
  return 1 + randomInt(rng, 10);
}

/** Eingabe eines echten W10: „0“ zählt als 10; sonst 1–10. Ungültig → null. */
export function parseD10(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (value === 0) return 10;
  return value >= 1 && value <= 10 ? value : null;
}
