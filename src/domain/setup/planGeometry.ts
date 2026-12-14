// Lage der Aufstellpositionen im Gleisplan (nur Darstellung): Mittellinie eines Standorts ab der
// Zufahrt als Polylinie in Weltkoordinaten, Punkte und Richtung in einem Abstand ab der Zufahrt.
import type { Point } from '../geometry';
import type { TrackSystem } from '../track/catalog';
import type { LayoutContent, LayoutLocation } from '../track/layout';
import { locationGeometry } from '../track/locationGeometry';
import { pieceCenterlines, piecePorts } from '../track/placement';
import { slotLength, type LocationSlots } from './positions';

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export interface LocationPath {
  points: Point[];
  /** Kumulierte Länge je Punkt. */
  lengths: number[];
  /** Fahrweglänge laut Katalog (mm) und Nutzlänge; der Freihaltebereich liegt an der Zufahrt. */
  lengthMm: number;
  usableMm: number;
}

export function locationPath(
  content: LayoutContent,
  system: TrackSystem,
  location: LayoutLocation,
): LocationPath | null {
  const geometry = locationGeometry(content, system, location);
  if (geometry.status !== 'ok' || !location.accessPort) return null;
  const access = location.accessPort;
  const accessPiece = content.pieces.find((piece) => piece.id === access.pieceId);
  const accessPort = accessPiece
    ? piecePorts(accessPiece, system).find((port) => port.ref.portId === access.portId)
    : undefined;
  if (!accessPort) return null;
  let cursor: Point = { x: accessPort.x, y: accessPort.y };
  const points: Point[] = [cursor];
  for (const pieceId of geometry.pieceOrder) {
    const piece = content.pieces.find((candidate) => candidate.id === pieceId);
    const [line] = piece ? pieceCenterlines(piece, system) : [];
    if (!line || line.length < 2) continue;
    const first = line[0] as Point;
    const last = line[line.length - 1] as Point;
    const oriented = dist(first, cursor) <= dist(last, cursor) ? line : [...line].reverse();
    points.push(...oriented.slice(1));
    cursor = oriented[oriented.length - 1] as Point;
  }
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push((lengths[i - 1] ?? 0) + dist(points[i - 1] as Point, points[i] as Point));
  }
  return { points, lengths, lengthMm: geometry.lengthMm, usableMm: geometry.usableMm };
}

/** Punkt und Richtung (Grad) bei einem Abstand in mm ab der Zufahrt (Nutzlängen-Koordinate). */
export function pointAlong(
  path: LocationPath,
  offsetMm: number,
): { point: Point; angleDeg: number } {
  const total = path.lengths[path.lengths.length - 1] ?? 0;
  const scale = path.lengthMm > 0 ? total / path.lengthMm : 1;
  const clearance = Math.max(0, path.lengthMm - path.usableMm);
  const target = Math.min(total, Math.max(0, (offsetMm + clearance) * scale));
  for (let i = 1; i < path.points.length; i++) {
    const end = path.lengths[i] ?? 0;
    if (end >= target || i === path.points.length - 1) {
      const start = path.lengths[i - 1] ?? 0;
      const a = path.points[i - 1] as Point;
      const b = path.points[i] as Point;
      const t = end > start ? (target - start) / (end - start) : 0;
      return {
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        angleDeg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      };
    }
  }
  return { point: path.points[0] ?? { x: 0, y: 0 }, angleDeg: 0 };
}

/** Mittelpunkte der Positionen eines Standorts (gleiche Rasterlage wie placementsFromGrid). */
export function slotCenters(
  path: LocationPath,
  location: LocationSlots,
  maxLengthMm: number,
): { point: Point; angleDeg: number; lengthMm: number }[] {
  const slotMm = slotLength(location, maxLengthMm);
  const base =
    location.farEnd === 'buffer'
      ? Math.max(0, location.usableMm - location.slots.length * slotMm)
      : 0;
  return location.slots.map((_, index) => ({
    ...pointAlong(path, base + (index + 0.5) * slotMm),
    lengthMm: slotMm,
  }));
}
