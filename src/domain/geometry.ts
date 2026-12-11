// Ebene Geometrie in Modell-Millimetern. Koordinatensystem wie der Gleiskatalog:
// x nach rechts, y nach unten, Winkel in Grad im Uhrzeigersinn.

export interface Point {
  x: number;
  y: number;
}

/** Lage eines Objekts: Ursprung in Weltkoordinaten und Drehung im Uhrzeigersinn. */
export interface Pose extends Point {
  rotationDeg: number;
}

export function normalizeDeg(angle: number): number {
  const value = angle % 360;
  return value < 0 ? value + 360 : value === 0 ? 0 : value;
}

export function toRad(angle: number): number {
  return (angle * Math.PI) / 180;
}

/** Lokalen Punkt in Weltkoordinaten umrechnen (Drehung um den Ursprung, dann Verschiebung). */
export function transformPoint(local: Point, pose: Pose): Point {
  const r = toRad(pose.rotationDeg);
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return {
    x: pose.x + local.x * cos - local.y * sin,
    y: pose.y + local.x * sin + local.y * cos,
  };
}

/** Weltpunkt in lokale Koordinaten einer Lage umrechnen. */
export function inversePoint(world: Point, pose: Pose): Point {
  const r = toRad(-pose.rotationDeg);
  const dx = world.x - pose.x;
  const dy = world.y - pose.y;
  return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Kleinster Winkelabstand zweier Richtungen in Grad (0–180). */
export function angleDifference(a: number, b: number): number {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return diff > 180 ? 360 - diff : diff;
}

/** Abweichung von exakt entgegengesetzten Richtungen (0 = genau 180° auseinander). */
export function oppositionError(a: number, b: number): number {
  return angleDifference(a, b + 180);
}

/** Drehung einer Lage um einen Weltpunkt. */
export function rotatePoseAround(pose: Pose, pivot: Point, deltaDeg: number): Pose {
  const moved = transformPoint(
    { x: pose.x - pivot.x, y: pose.y - pivot.y },
    { x: pivot.x, y: pivot.y, rotationDeg: deltaDeg },
  );
  return { ...moved, rotationDeg: normalizeDeg(pose.rotationDeg + deltaDeg) };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: readonly Point[]): Bounds | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

export function roundMm(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
