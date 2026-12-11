// Reine Platzierungsfunktionen des Anlageneditors. Jede Funktion liefert einen neuen
// Anlageninhalt; Eingaben werden nie verändert. Gleisgeometrie kommt ausschließlich aus dem Katalog.
import {
  boundsOf,
  distance,
  normalizeDeg,
  oppositionError,
  rotatePoseAround,
  roundMm,
  transformPoint,
  type Bounds,
  type Point,
  type Pose,
} from '../geometry';
import {
  connectablePorts,
  isVerifiedGeometry,
  type CatalogItem,
  type TrackSystem,
} from './catalog';
import {
  nextPieceId,
  portKey,
  samePort,
  type LayoutContent,
  type PortRef,
  type TrackPiece,
} from './layout';

/** Lage- und Richtungstoleranz, ab der zwei Anschlüsse als zusammenpassend gelten. */
export const connectionToleranceMm = 2;
export const connectionToleranceDeg = 1;
/** Fangradius beim Ziehen: Anschlüsse rasten innerhalb dieses Abstands ein. */
export const snapRadiusMm = 25;

export interface WorldPort {
  ref: PortRef;
  x: number;
  y: number;
  headingDeg: number;
  connectable: boolean;
}

export function catalogItemOf(piece: TrackPiece, system: TrackSystem): CatalogItem | undefined {
  return system.byArticle.get(piece.articleNumber);
}

export function poseOf(piece: TrackPiece): Pose {
  return { x: piece.x, y: piece.y, rotationDeg: piece.rotationDeg };
}

function localPorts(piece: TrackPiece, item: CatalogItem | undefined) {
  return piece.derivedPorts?.ports ?? item?.connections ?? [];
}

export function piecePorts(piece: TrackPiece, system: TrackSystem): WorldPort[] {
  const item = catalogItemOf(piece, system);
  const pose = poseOf(piece);
  return localPorts(piece, item).map((port) => {
    const world = transformPoint(port, pose);
    return {
      ref: { pieceId: piece.id, portId: port.id },
      x: world.x,
      y: world.y,
      headingDeg: normalizeDeg(port.headingDeg + piece.rotationDeg),
      connectable: port.connectable !== false,
    };
  });
}

/** Mittellinien aller Fahrwege in Weltkoordinaten (Darstellung, Treffertest). */
export function pieceCenterlines(piece: TrackPiece, system: TrackSystem): Point[][] {
  const item = catalogItemOf(piece, system);
  const pose = poseOf(piece);
  if (piece.derivedPorts) {
    // Hypothese ohne Fahrwege: gerade Verbindung der Anschlusspaare (0–1, 2–3 …), nur zur Anzeige.
    const ports = piece.derivedPorts.ports;
    const lines: Point[][] = [];
    for (let index = 0; index + 1 < ports.length; index += 2) {
      const from = ports[index];
      const to = ports[index + 1];
      if (from && to) lines.push([transformPoint(from, pose), transformPoint(to, pose)]);
    }
    return lines;
  }
  if (!item) return [];
  return item.routes.map((route) => {
    const local =
      route.centerline && route.centerline.length > 1
        ? route.centerline.map(([x, y]) => ({ x, y }))
        : [route.fromPort, route.toPort]
            .map((id) => item.connections.find((port) => port.id === id))
            .filter((port): port is NonNullable<typeof port> => port !== undefined);
    return local.map((point) => transformPoint(point, pose));
  });
}

export function allPorts(content: LayoutContent, system: TrackSystem): WorldPort[] {
  return content.pieces.flatMap((piece) => piecePorts(piece, system));
}

export function linkedPortKeys(content: LayoutContent): Set<string> {
  const keys = new Set<string>();
  for (const connection of content.connections) {
    keys.add(portKey(connection.a));
    keys.add(portKey(connection.b));
  }
  return keys;
}

/** Verbindbare Anschlüsse ohne Verbindung. */
export function openPorts(content: LayoutContent, system: TrackSystem): WorldPort[] {
  const linked = linkedPortKeys(content);
  return allPorts(content, system).filter(
    (port) => port.connectable && !linked.has(portKey(port.ref)),
  );
}

export function portsMatch(a: WorldPort, b: WorldPort): boolean {
  return (
    distance(a, b) <= connectionToleranceMm &&
    oppositionError(a.headingDeg, b.headingDeg) <= connectionToleranceDeg
  );
}

/** Lage, in der Anschluss `portId` des Artikels genau an `target` anschließt. */
export function attachPose(
  item: CatalogItem,
  portId: string,
  target: { x: number; y: number; headingDeg: number },
): Pose {
  const port = item.connections.find((candidate) => candidate.id === portId);
  if (!port) throw new Error(`Artikel ${item.articleNumber} hat keinen Anschluss ${portId}`);
  const rotationDeg = normalizeDeg(target.headingDeg + 180 - port.headingDeg);
  const offset = transformPoint(port, { x: 0, y: 0, rotationDeg });
  return { x: target.x - offset.x, y: target.y - offset.y, rotationDeg };
}

function roundPiece(piece: TrackPiece): TrackPiece {
  return {
    ...piece,
    x: roundMm(piece.x),
    y: roundMm(piece.y),
    rotationDeg: roundMm(normalizeDeg(piece.rotationDeg), 4),
  };
}

export interface AddPieceOptions {
  /** Offener Anschluss, an den das neue Stück angesetzt wird. */
  attachTo?: PortRef;
  /** Anschluss des neuen Stücks, der angesetzt wird (Standard: erster verbindbarer). */
  ownPortId?: string;
  /** Lage ohne Ansetzen (z. B. Mitte der Ansicht). */
  pose?: Pose;
}

export interface AddPieceResult {
  content: LayoutContent;
  pieceId: string;
}

/**
 * Fügt ein Gleisstück aus dem Katalog hinzu. Nur verifizierte Geometrie darf eingerastet werden;
 * nach dem Einfügen werden zusammenfallende Anschlüsse automatisch verbunden.
 */
export function addPiece(
  content: LayoutContent,
  system: TrackSystem,
  articleNumber: string,
  options: AddPieceOptions = {},
): AddPieceResult {
  const item = system.byArticle.get(articleNumber);
  if (!item) throw new Error(`Unbekannter Artikel ${articleNumber}`);
  if (!isVerifiedGeometry(item)) {
    throw new Error(`Artikel ${articleNumber} hat keine freigegebene Geometrie`);
  }
  const id = nextPieceId(content.pieces);
  let pose: Pose = options.pose ?? { x: 0, y: 0, rotationDeg: 0 };
  if (options.attachTo) {
    const target = openPorts(content, system).find((port) =>
      samePort(port.ref, options.attachTo as PortRef),
    );
    if (!target) throw new Error('Anschluss ist nicht frei');
    const ownPortId = options.ownPortId ?? connectablePorts(item)[0]?.id;
    if (!ownPortId) throw new Error(`Artikel ${articleNumber} hat keinen verbindbaren Anschluss`);
    pose = attachPose(item, ownPortId, target);
  }
  const piece = roundPiece({ id, articleNumber, ...pose, clearanceMm: 0 });
  const next = { ...content, pieces: [...content.pieces, piece] };
  return { content: connectCoincidentPorts(next, system, [id]), pieceId: id };
}

/** Verbindet offene Anschlüsse, die innerhalb der Toleranz zusammenfallen. */
export function connectCoincidentPorts(
  content: LayoutContent,
  system: TrackSystem,
  onlyPieceIds?: readonly string[],
): LayoutContent {
  const open = openPorts(content, system);
  const used = new Set<string>();
  const added = [];
  for (const a of open) {
    if (onlyPieceIds && !onlyPieceIds.includes(a.ref.pieceId)) continue;
    if (used.has(portKey(a.ref))) continue;
    const partner = open.find(
      (b) => b.ref.pieceId !== a.ref.pieceId && !used.has(portKey(b.ref)) && portsMatch(a, b),
    );
    if (!partner) continue;
    used.add(portKey(a.ref));
    used.add(portKey(partner.ref));
    added.push({ a: a.ref, b: partner.ref });
  }
  return added.length ? { ...content, connections: [...content.connections, ...added] } : content;
}

export function removePieces(content: LayoutContent, pieceIds: readonly string[]): LayoutContent {
  const removed = new Set(pieceIds);
  const locations = content.locations.map((location) => ({
    ...location,
    pieceIds: location.pieceIds.filter((id) => !removed.has(id)),
    accessPort:
      location.accessPort && removed.has(location.accessPort.pieceId) ? null : location.accessPort,
  }));
  return {
    ...content,
    pieces: content.pieces.filter((piece) => !removed.has(piece.id)),
    connections: content.connections.filter(
      (connection) => !removed.has(connection.a.pieceId) && !removed.has(connection.b.pieceId),
    ),
    locations,
  };
}

/** Löst alle Verbindungen der Stücke zum Rest der Anlage (die Stücke bleiben liegen). */
export function detachPieces(content: LayoutContent, pieceIds: readonly string[]): LayoutContent {
  const set = new Set(pieceIds);
  return {
    ...content,
    connections: content.connections.filter(
      (connection) => set.has(connection.a.pieceId) === set.has(connection.b.pieceId),
    ),
  };
}

/** Alle über Verbindungen erreichbaren Stücke (starre Gruppe beim Verschieben und Drehen). */
export function connectedGroup(content: LayoutContent, pieceId: string): string[] {
  const neighbours = new Map<string, string[]>();
  for (const { a, b } of content.connections) {
    neighbours.set(a.pieceId, [...(neighbours.get(a.pieceId) ?? []), b.pieceId]);
    neighbours.set(b.pieceId, [...(neighbours.get(b.pieceId) ?? []), a.pieceId]);
  }
  const seen = new Set([pieceId]);
  const queue = [pieceId];
  while (queue.length) {
    const current = queue.shift() as string;
    for (const next of neighbours.get(current) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return content.pieces.filter((piece) => seen.has(piece.id)).map((piece) => piece.id);
}

export function movePieces(
  content: LayoutContent,
  pieceIds: readonly string[],
  dx: number,
  dy: number,
): LayoutContent {
  const set = new Set(pieceIds);
  return {
    ...content,
    pieces: content.pieces.map((piece) =>
      set.has(piece.id) ? roundPiece({ ...piece, x: piece.x + dx, y: piece.y + dy }) : piece,
    ),
  };
}

export function rotatePieces(
  content: LayoutContent,
  pieceIds: readonly string[],
  pivot: Point,
  deltaDeg: number,
): LayoutContent {
  const set = new Set(pieceIds);
  return {
    ...content,
    pieces: content.pieces.map((piece) => {
      if (!set.has(piece.id)) return piece;
      const pose = rotatePoseAround(poseOf(piece), pivot, deltaDeg);
      return roundPiece({ ...piece, ...pose });
    }),
  };
}

export interface SnapCandidate {
  moving: WorldPort;
  target: WorldPort;
  dx: number;
  dy: number;
  /** Zusätzliche Drehung der Gruppe um den bewegten Anschluss, damit die Richtungen passen. */
  rotationDeg: number;
}

/**
 * Nächster Einrastpunkt für eine bewegte Gruppe: ein offener Anschluss der Gruppe in der Nähe
 * eines offenen Anschlusses außerhalb. Liefert Verschiebung und Drehung zum genauen Anschluss.
 */
export function findSnap(
  content: LayoutContent,
  system: TrackSystem,
  groupIds: readonly string[],
  radiusMm = snapRadiusMm,
): SnapCandidate | null {
  const group = new Set(groupIds);
  const open = openPorts(content, system);
  let best: SnapCandidate | null = null;
  let bestDistance = radiusMm;
  for (const moving of open) {
    if (!group.has(moving.ref.pieceId)) continue;
    for (const target of open) {
      if (group.has(target.ref.pieceId)) continue;
      const gap = distance(moving, target);
      if (gap > bestDistance) continue;
      const rotationDeg = normalizeDeg(target.headingDeg + 180 - moving.headingDeg);
      const signed = rotationDeg > 180 ? rotationDeg - 360 : rotationDeg;
      // Nur einrasten, wenn die Richtungen schon ungefähr passen (kein Umklappen beim Ziehen).
      if (Math.abs(signed) > 30) continue;
      best = {
        moving,
        target,
        dx: target.x - moving.x,
        dy: target.y - moving.y,
        rotationDeg: signed,
      };
      bestDistance = gap;
    }
  }
  return best;
}

/** Wendet einen Einrastpunkt an: drehen um den bewegten Anschluss, verschieben, verbinden. */
export function applySnap(
  content: LayoutContent,
  system: TrackSystem,
  groupIds: readonly string[],
  snap: SnapCandidate,
): LayoutContent {
  const rotated = rotatePieces(content, groupIds, snap.moving, snap.rotationDeg);
  const moved = movePieces(rotated, groupIds, snap.dx, snap.dy);
  return connectCoincidentPorts(moved, system, groupIds);
}

/** Ausdehnung aller Anschlüsse und Mittellinien. */
export function contentBounds(content: LayoutContent, system: TrackSystem): Bounds | null {
  return boundsOf(content.pieces.flatMap((piece) => pieceCenterlines(piece, system).flat()));
}

/**
 * Setzt ein an genau einem Anschluss verbundenes Stück mit seinem nächsten verbindbaren Anschluss
 * an dieselbe Stelle (z. B. Weiche mit Abzweig statt Spitze ansetzen). Liefert null, wenn das Stück
 * nicht genau eine Verbindung hat.
 */
export function reattachPiece(
  content: LayoutContent,
  system: TrackSystem,
  pieceId: string,
): LayoutContent | null {
  const piece = content.pieces.find((candidate) => candidate.id === pieceId);
  const item = piece && catalogItemOf(piece, system);
  if (!piece || !item || piece.derivedPorts) return null;
  const links = content.connections.filter(
    (connection) => connection.a.pieceId === pieceId || connection.b.pieceId === pieceId,
  );
  const [link] = links;
  if (links.length !== 1 || !link) return null;
  const own = link.a.pieceId === pieceId ? link.a : link.b;
  const other = link.a.pieceId === pieceId ? link.b : link.a;
  const otherPiece = content.pieces.find((candidate) => candidate.id === other.pieceId);
  const target =
    otherPiece && piecePorts(otherPiece, system).find((port) => samePort(port.ref, other));
  const ports = connectablePorts(item);
  const index = ports.findIndex((port) => port.id === own.portId);
  const next = ports[(index + 1) % ports.length];
  if (!target || !next || ports.length < 2) return null;
  const pose = attachPose(item, next.id, target);
  const moved = roundPiece({ ...piece, ...pose });
  return connectCoincidentPorts(
    {
      ...content,
      pieces: content.pieces.map((candidate) => (candidate.id === pieceId ? moved : candidate)),
      connections: content.connections.map((connection) =>
        connection === link ? { a: { pieceId, portId: next.id }, b: other } : connection,
      ),
    },
    system,
    [pieceId],
  );
}
