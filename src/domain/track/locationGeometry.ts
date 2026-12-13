// Nutzbare Länge eines Standorts. Ein Standort ist eine einfache Gleiskette ohne Weichen, die von
// der Zufahrt aus durchlaufen wird; Positionen zählen in mm ab der Zufahrt („vorderster Wagen“ =
// der Zufahrt nächster). Längen kommen ausschließlich aus den Fahrwegen des Katalogs; der
// Freihaltebereich der beteiligten Gleise mindert die Nutzlänge.
import type { TrackSystem } from './catalog';
import { samePort, type LayoutContent, type LayoutLocation, type PortRef } from './layout';
import { catalogItemOf, piecePorts } from './placement';

export type FarEnd = 'buffer' | 'open' | 'continues';

export type LocationGeometry =
  | {
      status: 'ok';
      /** Summe der Fahrweglängen in mm. */
      lengthMm: number;
      /** Länge abzüglich Freihaltebereichen, ganzzahlig abgerundet. */
      usableMm: number;
      /** Gleise in Reihenfolge ab der Zufahrt. */
      pieceOrder: string[];
      farEnd: FarEnd;
    }
  | { status: 'invalid'; reason: LocationGeometryProblem; message: string; pieceIds: string[] };

export type LocationGeometryProblem =
  | 'noAccess'
  | 'accessUnknown'
  | 'accessInside'
  | 'branching'
  | 'notContiguous'
  | 'unknownArticle'
  | 'derivedGeometry';

function neighbourOf(content: LayoutContent, ref: PortRef): PortRef | null {
  for (const { a, b } of content.connections) {
    if (samePort(a, ref)) return b;
    if (samePort(b, ref)) return a;
  }
  return null;
}

function invalid(
  reason: LocationGeometryProblem,
  message: string,
  pieceIds: string[] = [],
): LocationGeometry {
  return { status: 'invalid', reason, message, pieceIds };
}

export function locationGeometry(
  content: LayoutContent,
  system: TrackSystem,
  location: LayoutLocation,
): LocationGeometry {
  const label = location.name.trim() || 'Unbenannter Standort';
  const members = new Set(location.pieceIds);
  const access = location.accessPort;
  if (!access) return invalid('noAccess', `Standort „${label}“ hat keine Zufahrt.`);
  if (!members.has(access.pieceId)) {
    return invalid(
      'accessUnknown',
      `Die Zufahrt von „${label}“ liegt nicht auf einem seiner Gleise.`,
      [access.pieceId],
    );
  }
  const outside = neighbourOf(content, access);
  if (outside && members.has(outside.pieceId)) {
    return invalid(
      'accessInside',
      `Die Zufahrt von „${label}“ führt in den Standort hinein statt nach außen.`,
      [access.pieceId],
    );
  }

  const order: string[] = [];
  let lengthMm = 0;
  let entry: PortRef = access;
  let farEnd: FarEnd;
  for (;;) {
    const piece = content.pieces.find((candidate) => candidate.id === entry.pieceId);
    const item = piece && catalogItemOf(piece, system);
    if (!piece || !item) {
      return invalid('unknownArticle', `„${label}“ enthält ein unbekanntes Gleis.`, [
        entry.pieceId,
      ]);
    }
    if (piece.derivedPorts) {
      return invalid(
        'derivedGeometry',
        `„${label}“ enthält Gleis ${piece.id} ohne bestätigte Geometrie.`,
        [piece.id],
      );
    }
    // Nur Gleise mit genau einem Fahrweg (keine Weichen, Kreuzungen) bilden eine eindeutige Kette.
    const [route, ...more] = item.routes;
    if (!route || more.length > 0) {
      return invalid(
        'branching',
        `„${label}“ enthält mit ${piece.id} eine Weiche oder Kreuzung. Standorte müssen einfache Gleisketten sein.`,
        [piece.id],
      );
    }
    const exitPortId =
      route.fromPort === entry.portId
        ? route.toPort
        : route.toPort === entry.portId
          ? route.fromPort
          : null;
    if (!exitPortId) {
      return invalid('notContiguous', `„${label}“: Gleis ${piece.id} wird nicht durchfahren.`, [
        piece.id,
      ]);
    }
    order.push(piece.id);
    lengthMm += route.lengthMm;
    const exitPort = item.connections.find((port) => port.id === exitPortId);
    if (exitPort?.connectable === false) {
      farEnd = 'buffer';
      break;
    }
    const next = neighbourOf(content, { pieceId: piece.id, portId: exitPortId });
    if (!next) {
      farEnd = 'open';
      break;
    }
    if (!members.has(next.pieceId)) {
      farEnd = 'continues';
      break;
    }
    if (order.includes(next.pieceId)) {
      return invalid('notContiguous', `„${label}“ bildet einen Kreis.`, [next.pieceId]);
    }
    entry = next;
  }

  const missing = location.pieceIds.filter((id) => !order.includes(id));
  if (missing.length > 0) {
    return invalid(
      'notContiguous',
      `„${label}“: ${missing.join(', ')} liegt nicht auf der Gleiskette ab der Zufahrt.`,
      missing,
    );
  }
  const clearance = content.pieces
    .filter((piece) => members.has(piece.id))
    .reduce((sum, piece) => sum + piece.clearanceMm, 0);
  return {
    status: 'ok',
    lengthMm: Math.round(lengthMm * 10) / 10,
    usableMm: Math.max(0, Math.floor(lengthMm - clearance)),
    pieceOrder: order,
    farEnd,
  };
}

export interface AccessOption {
  ref: PortRef;
  /** Lage und Richtung des Anschlusses; der Pfeil zeigt nach außen, in den Standort hinein von außen gesehen. */
  x: number;
  y: number;
  headingDeg: number;
  /** Gleis außerhalb des Standorts, an das der Anschluss grenzt (null = offenes Ende). */
  outsidePieceId: string | null;
}

/**
 * Mögliche Zufahrten eines Standorts: Anschlüsse seiner Gleise, die nach außen zeigen, also mit
 * einem Gleis außerhalb verbunden oder noch offen sind. Anschlüsse zwischen Gleisen desselben
 * Standorts und Prellböcke kommen nicht in Frage.
 */
export function accessOptions(
  content: LayoutContent,
  system: TrackSystem,
  location: LayoutLocation,
): AccessOption[] {
  const members = new Set(location.pieceIds);
  return content.pieces
    .filter((piece) => members.has(piece.id))
    .flatMap((piece) => piecePorts(piece, system))
    .flatMap((port) => {
      if (!port.connectable) return [];
      const neighbour = neighbourOf(content, port.ref);
      if (neighbour && members.has(neighbour.pieceId)) return [];
      return [
        {
          ref: port.ref,
          x: port.x,
          y: port.y,
          headingDeg: port.headingDeg,
          outsidePieceId: neighbour?.pieceId ?? null,
        },
      ];
    });
}

export const farEndLabels: Record<FarEnd, string> = {
  buffer: 'Prellbock',
  open: 'offenes Ende',
  continues: 'Gleis läuft weiter',
};
