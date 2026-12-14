// Starrkörper-Einpassung von Katalog-Anschlüssen in gemessene Anschlüsse (2D, kleinste Quadrate):
// Drehung und Verschiebung, keine Skalierung, keine Spiegelung. Prüft die innere Geometrie eines
// Artikels (Lage und Richtung der Anschlüsse zueinander) gegen Referenzdaten: Bei n Anschlüssen
// stehen 3n Messwerte drei Freiheitsgraden gegenüber, der Rest zeigt die Abweichung.
import { normalizeDeg, oppositionError, transformPoint, type Point } from '../geometry';

export interface DirectedPoint extends Point {
  headingDeg: number;
}

export interface PortFit {
  pose: { x: number; y: number; rotationDeg: number };
  /** Abstand je Anschluss in mm. */
  gapsMm: number[];
  /** Richtungsabweichung je Anschluss in Grad. */
  anglesDeg: number[];
  maxGapMm: number;
  maxAngleDeg: number;
}

/**
 * local[i] (Katalog, Anschlusskoordinaten) soll auf target[i] (Welt) fallen; Richtungen werden
 * gleichsinnig verglichen (target enthält die erwartete Anschlussrichtung des Artikels).
 */
export function fitPorts(
  local: readonly DirectedPoint[],
  target: readonly DirectedPoint[],
): PortFit {
  if (local.length !== target.length || local.length < 2) {
    throw new Error('Für eine Einpassung werden mindestens zwei zugeordnete Anschlüsse benötigt.');
  }
  const n = local.length;
  const mean = (points: readonly Point[]) => ({
    x: points.reduce((sum, p) => sum + p.x, 0) / n,
    y: points.reduce((sum, p) => sum + p.y, 0) / n,
  });
  const cl = mean(local);
  const ct = mean(target);
  let dot = 0;
  let cross = 0;
  local.forEach((p, i) => {
    const q = target[i] as DirectedPoint;
    const ax = p.x - cl.x;
    const ay = p.y - cl.y;
    const bx = q.x - ct.x;
    const by = q.y - ct.y;
    dot += ax * bx + ay * by;
    cross += ax * by - ay * bx;
  });
  const rotationDeg = normalizeDeg((Math.atan2(cross, dot) * 180) / Math.PI);
  const rotatedCentre = transformPoint(cl, { x: 0, y: 0, rotationDeg });
  const pose = { x: ct.x - rotatedCentre.x, y: ct.y - rotatedCentre.y, rotationDeg };
  const gapsMm: number[] = [];
  const anglesDeg: number[] = [];
  local.forEach((p, i) => {
    const q = target[i] as DirectedPoint;
    const world = transformPoint(p, pose);
    gapsMm.push(Math.hypot(world.x - q.x, world.y - q.y));
    // oppositionError misst Abweichung von 180°; gleichsinnig = gegen die Gegenrichtung messen.
    anglesDeg.push(oppositionError(normalizeDeg(p.headingDeg + rotationDeg), q.headingDeg + 180));
  });
  return {
    pose,
    gapsMm,
    anglesDeg,
    maxGapMm: Math.max(...gapsMm),
    maxAngleDeg: Math.max(...anglesDeg),
  };
}
