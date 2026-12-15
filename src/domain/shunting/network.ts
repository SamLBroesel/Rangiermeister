// Abschnittsnetz für das Rangiermodell (docs/Machbarkeitspruefung.md, docs/Phase3-Rangiermodell.md).
//
// - Abschnitt: maximale Kette von Gleisen mit genau einem Fahrweg (keine Weichen/Kreuzungen),
//   getrennt an Standortgrenzen. Fahrzeuge stehen nur in Abschnitten, nie auf Weichen.
// - Kapazität: Summe der Fahrweglängen minus Freihaltebereiche, abgerundet (wie Standort-Nutzlänge).
// - Fahrstraße: von einem Abschnittsende über Weichen (nur gültige Fahrwege, keine Spitzkehre)
//   und ggf. durch weitere Abschnitte (die dann leer sein müssen) bis zum Ende eines Zielabschnitts.
import type { TrackSystem } from '../track/catalog';
import { portKey, samePort, type LayoutContent, type PortRef } from '../track/layout';
import { catalogItemOf } from '../track/placement';
import { locationAllows } from '../track/locations';

export type End = 'a' | 'b';

export interface Segment {
  id: string;
  /** Gleise in Reihenfolge von Ende a nach Ende b. */
  pieceIds: string[];
  ends: Record<End, PortRef>;
  /** Ende ohne Weiterfahrt (Prellbock oder offenes Gleisende). */
  deadEnd: Record<End, boolean>;
  capacityMm: number;
  locationId: string | null;
  /** Dürfen hier Wagen stehen bleiben? Nein bei Standorten nur für Loks (Durchfahren erlaubt). */
  wagonsAllowed: boolean;
}

export interface JunctionStep {
  pieceId: string;
  fromPort: string;
  toPort: string;
  requiredState: string | null;
}

export interface NetworkRoute {
  fromSegment: string;
  exitEnd: End;
  toSegment: string;
  entryEnd: End;
  /** Durchfahrene Abschnitte (müssen leer sein). */
  via: string[];
  steps: JunctionStep[];
}

export interface Network {
  segments: Segment[];
  segmentIndex: Map<string, number>;
  /** Schlüssel `${segmentId}:${end}`. */
  routes: Map<string, NetworkRoute[]>;
  /** Standort → Abschnitt und dessen Zufahrtsende. */
  locations: Map<string, { segmentId: string; accessEnd: End }>;
  /**
   * Rangierpositionen: je weichenfreiem Abschnitt ohne Standort (Kennung siehe
   * shuntingPositionId). Nur zwischendurch belegbar; ob der kürzeste Wagen hineinpasst, prüft das
   * Rangiermodell (shuntingPositionOf).
   */
  shuntingPositions: Map<string, { segmentId: string; accessEnd: End }>;
}

export function isShuntingPositionId(id: string): boolean {
  return id.startsWith('rangier-');
}

/** Kennung einer Rangierposition, abgeleitet vom ersten Gleisstück des Abschnitts. */
export function shuntingPositionId(firstPieceId: string): string {
  return `rangier-${firstPieceId}`;
}

export function routeKey(segmentId: string, end: End): string {
  return `${segmentId}:${end}`;
}

export function otherEnd(end: End): End {
  return end === 'a' ? 'b' : 'a';
}

interface StoragePiece {
  id: string;
  ports: [string, string];
  lengthMm: number;
  clearanceMm: number;
  locationId: string | null;
}

export function buildNetwork(content: LayoutContent, system: TrackSystem): Network {
  const locationOf = new Map<string, string>();
  for (const location of content.locations) {
    if (location.shuntingPosition) continue;
    for (const id of location.pieceIds) locationOf.set(id, location.id);
  }
  // In der Aufstellung abgewählte Standorte sind im Spiel quasi nicht vorhanden: kein Fahrweg
  // führt hinein, hindurch oder heraus, und sie sind kein Standort des Netzes.
  const wagonsForbidden = new Set(
    content.locations
      .filter((location) => !locationAllows(content, location).wagons)
      .map((location) => location.id),
  );
  const closedLocations = new Set(
    content.locations.filter((location) => location.closed).map((location) => location.id),
  );

  const partner = new Map<string, PortRef>();
  for (const { a, b } of content.connections) {
    partner.set(portKey(a), b);
    partner.set(portKey(b), a);
  }

  const storage = new Map<string, StoragePiece>();
  const junctions = new Map<
    string,
    { routes: { fromPort: string; toPort: string; requiredState: string | null }[] }
  >();
  const nonConnectable = new Set<string>();
  for (const piece of content.pieces) {
    const item = catalogItemOf(piece, system);
    if (!item) continue;
    for (const port of item.connections)
      if (port.connectable === false)
        nonConnectable.add(portKey({ pieceId: piece.id, portId: port.id }));
    if (piece.derivedPorts) {
      // Hypothetische Geometrie: nicht befahrbar (Anlage wäre ohnehin nicht freigegeben).
      junctions.set(piece.id, { routes: [] });
      continue;
    }
    const [route, ...more] = item.routes;
    if (route && more.length === 0) {
      storage.set(piece.id, {
        id: piece.id,
        ports: [route.fromPort, route.toPort],
        lengthMm: route.lengthMm,
        clearanceMm: piece.clearanceMm,
        locationId: locationOf.get(piece.id) ?? null,
      });
    } else {
      junctions.set(piece.id, {
        routes: item.routes.map((entry) => ({
          fromPort: entry.fromPort,
          toPort: entry.toPort,
          requiredState: entry.requiredState,
        })),
      });
    }
  }

  // Nachbar eines Speichergleises über einen seiner Fahrweg-Anschlüsse, wenn er zur selben Kette gehört.
  const chainNeighbour = (
    piece: StoragePiece,
    portId: string,
  ): { piece: StoragePiece; portId: string } | null => {
    const next = partner.get(portKey({ pieceId: piece.id, portId }));
    if (!next) return null;
    const other = storage.get(next.pieceId);
    if (!other || other.locationId !== piece.locationId || !other.ports.includes(next.portId))
      return null;
    return { piece: other, portId: next.portId };
  };
  const otherPort = (piece: StoragePiece, portId: string) =>
    piece.ports[0] === portId ? piece.ports[1] : piece.ports[0];

  const segments: Segment[] = [];
  const segmentOfPiece = new Map<string, string>();
  for (const start of content.pieces) {
    const first = storage.get(start.id);
    if (!first || segmentOfPiece.has(first.id)) continue;
    // Zum Ende a laufen: vom Startstück über Anschluss ports[0] so weit wie möglich.
    let piece = first;
    let outward = first.ports[0];
    const guard = new Set([first.id]);
    for (;;) {
      const next = chainNeighbour(piece, outward);
      if (!next || guard.has(next.piece.id)) break;
      guard.add(next.piece.id);
      piece = next.piece;
      outward = otherPort(next.piece, next.portId);
    }
    // Jetzt von Ende a nach b sammeln.
    const id = `S${segments.length + 1}`;
    const pieceIds: string[] = [];
    let lengthMm = 0;
    let clearance = 0;
    const endA: PortRef = { pieceId: piece.id, portId: outward };
    let current = piece;
    let inPort = outward;
    for (;;) {
      pieceIds.push(current.id);
      segmentOfPiece.set(current.id, id);
      lengthMm += current.lengthMm;
      clearance += current.clearanceMm;
      const out = otherPort(current, inPort);
      const next = chainNeighbour(current, out);
      if (!next || segmentOfPiece.has(next.piece.id)) {
        const endB: PortRef = { pieceId: current.id, portId: out };
        const dead = (ref: PortRef) =>
          nonConnectable.has(portKey(ref)) || !partner.has(portKey(ref));
        segments.push({
          id,
          pieceIds,
          ends: { a: endA, b: endB },
          deadEnd: { a: dead(endA), b: dead(endB) },
          capacityMm: Math.max(0, Math.floor(lengthMm - clearance)),
          locationId: current.locationId,
          wagonsAllowed: current.locationId === null || !wagonsForbidden.has(current.locationId),
        });
        break;
      }
      current = next.piece;
      inPort = next.portId;
    }
  }

  const segmentIndex = new Map(segments.map((segment, index) => [segment.id, index]));
  const endAt = new Map<string, { segmentId: string; end: End }>();
  for (const segment of segments) {
    endAt.set(portKey(segment.ends.a), { segmentId: segment.id, end: 'a' });
    endAt.set(portKey(segment.ends.b), { segmentId: segment.id, end: 'b' });
  }

  const routes = new Map<string, NetworkRoute[]>();
  for (const segment of segments) {
    for (const exitEnd of ['a', 'b'] as const) {
      const found: NetworkRoute[] = [];
      const explore = (
        port: PortRef,
        via: string[],
        steps: JunctionStep[],
        usedJunctions: Set<string>,
      ) => {
        const next = partner.get(portKey(port));
        if (!next) return;
        const reached = endAt.get(portKey(next));
        if (reached) {
          if (reached.segmentId === segment.id || via.includes(reached.segmentId)) return;
          const reachedLocation = segments[segmentIndex.get(reached.segmentId) ?? -1]?.locationId;
          if (reachedLocation && closedLocations.has(reachedLocation)) return;
          found.push({
            fromSegment: segment.id,
            exitEnd,
            toSegment: reached.segmentId,
            entryEnd: reached.end,
            via,
            steps,
          });
          const through = segments[segmentIndex.get(reached.segmentId) ?? -1];
          if (through)
            explore(
              through.ends[otherEnd(reached.end)],
              [...via, through.id],
              steps,
              usedJunctions,
            );
          return;
        }
        const junction = junctions.get(next.pieceId);
        if (!junction || usedJunctions.has(next.pieceId)) return;
        for (const route of junction.routes) {
          const toPort =
            route.fromPort === next.portId
              ? route.toPort
              : route.toPort === next.portId
                ? route.fromPort
                : null;
          if (!toPort) continue;
          explore(
            { pieceId: next.pieceId, portId: toPort },
            via,
            [
              ...steps,
              {
                pieceId: next.pieceId,
                fromPort: next.portId,
                toPort,
                requiredState: route.requiredState,
              },
            ],
            new Set([...usedJunctions, next.pieceId]),
          );
        }
      };
      const closed = segment.locationId !== null && closedLocations.has(segment.locationId);
      if (!closed && !segment.deadEnd[exitEnd]) explore(segment.ends[exitEnd], [], [], new Set());
      routes.set(routeKey(segment.id, exitEnd), found);
    }
  }

  const locations = new Map<string, { segmentId: string; accessEnd: End }>();
  for (const location of content.locations) {
    if (location.closed || location.shuntingPosition) continue;
    const access = location.accessPort;
    const segmentId = location.pieceIds[0] ? segmentOfPiece.get(location.pieceIds[0]) : undefined;
    const segment = segmentId ? segments[segmentIndex.get(segmentId) ?? -1] : undefined;
    if (!segment || !access) continue;
    const accessEnd: End | null = samePort(segment.ends.a, access)
      ? 'a'
      : samePort(segment.ends.b, access)
        ? 'b'
        : null;
    if (accessEnd) locations.set(location.id, { segmentId: segment.id, accessEnd });
  }
  const shuntingPositions = new Map<string, { segmentId: string; accessEnd: End }>();
  for (const segment of segments) {
    const first = segment.pieceIds[0];
    if (segment.locationId === null && first) {
      shuntingPositions.set(shuntingPositionId(first), { segmentId: segment.id, accessEnd: 'a' });
    }
  }
  return { segments, segmentIndex, routes, locations, shuntingPositions };
}
