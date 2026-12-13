/** Unterscheidbare Standortfarben (mittlere Helligkeit, mit heller Schrift in Hell- und Dunkelmodus lesbar). */
export const locationColors = [
  '#2f7fb5',
  '#c0582b',
  '#4a8f4a',
  '#8a56b0',
  '#b8912a',
  '#b04a6e',
  '#2f958f',
  '#6f7a2f',
] as const;

/** Farbe eines Standorts anhand seiner Position in der Standortliste. */
export function locationColor(index: number): string {
  const count = locationColors.length;
  const safeIndex = ((index % count) + count) % count;
  return locationColors[safeIndex] ?? locationColors[0];
}
