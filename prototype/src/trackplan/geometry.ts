// Vorläufige Gleisplan-Darstellung für Phase 0.
//
// Platziert jedes Gleisstück der GLP-Importdaten anhand seines Rohankers (estimatedAnchorMm)
// und Rohwinkels mit der Nenngeometrie aus dem Gleiskatalog. Es wird nichts korrigiert, ergänzt
// oder eingerastet: Anschlüsse, deren berechnete Portpositionen nicht zusammenfallen, werden als
// Abweichung gemeldet. Die Annahmen (Anker = Katalogport A, Quellport n = n-ter Katalogport,
// GLP-Winkel gegen den Uhrzeigersinn) sind empirisch aus den Daten abgeleitet und erst in Phase 1
// zu verifizieren. Keine Solverfreigabe.

export interface CatalogConnection {
  id: string;
  x: number;
  y: number;
  headingDeg: number;
  connectable?: boolean;
}

export interface CatalogRoute {
  fromPort: string;
  toPort: string;
  lengthMm: number;
  requiredState: string | null;
  centerline: [number, number][];
}

export interface CatalogItem {
  articleNumber: string;
  name: string;
  type: string;
  lengthMm: number | null;
  radiusMm: number | null;
  angleDeg: number | null;
  geometryStatus: string;
  solverEnabled: boolean;
  connections: CatalogConnection[];
  routes: CatalogRoute[];
  icon: string;
  note: string;
  research?: {
    candidateConnections?: CatalogConnection[];
    candidateStraightRoutes?: { centerline: [number, number][] }[];
  };
}

export interface ImportedPiece {
  id: string;
  articleNumber: string;
  sourcePose: { x: number; y: number; angle: number };
  estimatedAnchorMm: { x: number; y: number };
  ports: { sourcePort: number; connected: boolean }[];
}

export interface ImportedConnection {
  from: { pieceId: string; sourcePort: number };
  to: { pieceId: string; sourcePort: number };
}

export interface ImportedLayout {
  name: string;
  boardMm: { width: number; height: number };
  solverEnabled: boolean;
  pieces: ImportedPiece[];
  connections: ImportedConnection[];
  openEnds: { pieceId: string; sourcePort: number }[];
}

export interface Point {
  x: number;
  y: number;
}

export type PieceDisplayStatus = 'nominal' | 'hypothesis' | 'unknown';

export interface PlacedPiece {
  id: string;
  articleNumber: string;
  name: string;
  type: string;
  geometryStatus: string;
  solverEnabled: boolean;
  displayStatus: PieceDisplayStatus;
  /** Mittellinien in Anlagen-mm (x rechts, y unten). */
  paths: Point[][];
  /** Weltpositionen der Katalogports in Reihenfolge der Quellports, soweit bekannt. */
  ports: (Point | null)[];
  anchor: Point;
  rotationDeg: number;
}

export interface ConnectionCheck {
  connection: ImportedConnection;
  /** Abstand der berechneten Portpositionen in mm; null, wenn ein Port geometrisch unbekannt ist. */
  gapMm: number | null;
  midpoint: Point | null;
}

export interface TrackPlanPreview {
  pieces: PlacedPiece[];
  checks: ConnectionCheck[];
  openEnds: { pieceId: string; position: Point | null }[];
  summary: {
    pieceCount: number;
    connectionCount: number;
    matchingConnections: number;
    deviatingConnections: number;
    unknownConnections: number;
    openEndCount: number;
    piecesWithoutGeometry: number;
  };
}

/** Toleranz, ab der zwei berechnete Portpositionen als abweichend gelten (mm). */
export const CONNECTION_TOLERANCE_MM = 2;

export function transformPoint(point: Point, anchor: Point, rotationDeg: number): Point {
  const radians = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: anchor.x + point.x * cos - point.y * sin,
    y: anchor.y + point.x * sin + point.y * cos,
  };
}

/** GLP-Winkel laufen gegen den Uhrzeigersinn, der Katalog im Uhrzeigersinn (y nach unten). */
export function rotationFromSourceAngle(sourceAngleDeg: number): number {
  return -sourceAngleDeg;
}

function placePiece(piece: ImportedPiece, item: CatalogItem | undefined): PlacedPiece {
  const anchor = piece.estimatedAnchorMm;
  const rotationDeg = rotationFromSourceAngle(piece.sourcePose.angle);
  const toWorld = (x: number, y: number) => transformPoint({ x, y }, anchor, rotationDeg);

  if (!item) {
    return {
      id: piece.id,
      articleNumber: piece.articleNumber,
      name: 'Unbekannter Artikel',
      type: 'unknown',
      geometryStatus: 'unknown',
      solverEnabled: false,
      displayStatus: 'unknown',
      paths: [],
      ports: piece.ports.map(() => null),
      anchor,
      rotationDeg,
    };
  }

  const hasGeometry = item.connections.length > 0;
  const hypothesisRoutes = item.research?.candidateStraightRoutes ?? [];
  const connections = hasGeometry ? item.connections : [];
  const paths = hasGeometry
    ? item.routes.map((route) => route.centerline.map(([x, y]) => toWorld(x, y)))
    : hypothesisRoutes.map((route) => route.centerline.map(([x, y]) => toWorld(x, y)));

  return {
    id: piece.id,
    articleNumber: item.articleNumber,
    name: item.name,
    type: item.type,
    geometryStatus: item.geometryStatus,
    solverEnabled: item.solverEnabled,
    displayStatus: hasGeometry ? 'nominal' : hypothesisRoutes.length > 0 ? 'hypothesis' : 'unknown',
    paths,
    ports: piece.ports.map(({ sourcePort }) => {
      const connection = connections[sourcePort];
      return connection ? toWorld(connection.x, connection.y) : null;
    }),
    anchor,
    rotationDeg,
  };
}

export function buildTrackPlanPreview(
  layout: ImportedLayout,
  catalogItems: readonly CatalogItem[],
): TrackPlanPreview {
  const catalog = new Map(catalogItems.map((item) => [item.articleNumber, item]));
  const pieces = layout.pieces.map((piece) => placePiece(piece, catalog.get(piece.articleNumber)));
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));
  const portOf = (pieceId: string, sourcePort: number) =>
    byId.get(pieceId)?.ports[sourcePort] ?? null;

  const checks = layout.connections.map((connection): ConnectionCheck => {
    const a = portOf(connection.from.pieceId, connection.from.sourcePort);
    const b = portOf(connection.to.pieceId, connection.to.sourcePort);
    if (!a || !b) return { connection, gapMm: null, midpoint: a ?? b };
    return {
      connection,
      gapMm: Math.hypot(a.x - b.x, a.y - b.y),
      midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  });

  const deviating = checks.filter(
    (check) => check.gapMm !== null && check.gapMm > CONNECTION_TOLERANCE_MM,
  ).length;
  const unknown = checks.filter((check) => check.gapMm === null).length;

  return {
    pieces,
    checks,
    openEnds: layout.openEnds.map((end) => ({
      pieceId: end.pieceId,
      position: portOf(end.pieceId, end.sourcePort),
    })),
    summary: {
      pieceCount: pieces.length,
      connectionCount: checks.length,
      matchingConnections: checks.length - deviating - unknown,
      deviatingConnections: deviating,
      unknownConnections: unknown,
      openEndCount: layout.openEnds.length,
      piecesWithoutGeometry: pieces.filter((piece) => piece.displayStatus !== 'nominal').length,
    },
  };
}

export function toSvgPath(points: readonly Point[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ');
}
