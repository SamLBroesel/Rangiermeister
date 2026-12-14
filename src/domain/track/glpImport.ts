// Überführung des GLP-Importentwurfs (data/example-layouts/*/layout-glp-import.json) in das
// interne Anlagenmodell. Die Originaldatei bleibt unverändert; es werden keine Verbindungen ergänzt.
//
// Koordinatenkonvention (aus den 50 geometrisch prüfbaren Verbindungen des Timesavers ermittelt,
// siehe docs/Gleisplan-Import.md):
// - estimatedAnchorMm ist nicht Anschluss A, sondern liegt quer zur Fahrtrichtung versetzt an der
//   Oberkante des Gleisumrisses: Anschluss A = Anker + Drehung · (0, Versatz).
// - Versatz 10,97 mm für alle Gleise; 53,04 mm für die linke Weiche 24611, deren Abzweig nach oben
//   (negatives y) reicht.
// - GLP-Winkel zählen gegen den Uhrzeigersinn: interne Drehung = −Winkel.
// - Quellport n ist der n-te Katalog-Anschluss. Ausnahme: Prellböcke, deren offenes Ende laut
//   openEnds auf Quellport 0 liegt, sind umgekehrt nummeriert und werden gedreht eingesetzt.
// Mit dieser Konvention passen alle 50 Verbindungen auf unter 1 mm (Rest: GLP rechnet mit 24°,
// der Katalog mit 24,3°). Artikel ohne Katalog-Anschlüsse erhalten ihre Anschlüsse ausschließlich
// als Hypothese aus den Nachbarn und bleiben gesperrt.
// - DKW 24624 (geprüft 14.12.2026, docs/DKW-24624.md): GLP nummeriert erst das durchgehende Gleis,
//   dann das schräge (Quellport 0–3 = Katalog B, C, A, D). Ihr GLP-Anker ist zwischen Timesaver und
//   Prüfgruppe nicht stimmig; die Lage wird deshalb in die vier geprüften Nachbarn eingepasst
//   (12 Messwerte, 3 Freiheitsgrade). Die Verbindungen zählen damit als geprüft.
import { z } from 'zod';
import {
  boundsOf,
  distance,
  inversePoint,
  normalizeDeg,
  oppositionError,
  roundMm,
  transformPoint,
  type Point,
} from '../geometry';
import type { CatalogPort, TrackSystem } from './catalog';
import type { LayoutContent, PortRef, TrackConnection, TrackPiece } from './layout';
import { piecePorts } from './placement';
import { fitPorts, type DirectedPoint } from './portFit';

const sourcePortSchema = z.object({
  pieceId: z.string(),
  sourcePort: z.number().int().nonnegative(),
});

export const glpImportSchema = z.object({
  schemaVersion: z.string(),
  name: z.string(),
  trackSystem: z.string(),
  boardMm: z.object({ width: z.number().positive(), height: z.number().positive() }),
  solverEnabled: z.boolean(),
  pieces: z.array(
    z.object({
      id: z.string(),
      articleNumber: z.string(),
      sourcePose: z.object({ x: z.number(), y: z.number(), angle: z.number() }),
      estimatedAnchorMm: z.object({ x: z.number(), y: z.number() }),
      ports: z.array(z.object({ sourcePort: z.number().int(), connected: z.boolean() })),
    }),
  ),
  connections: z.array(z.object({ from: sourcePortSchema, to: sourcePortSchema })),
  openEnds: z.array(sourcePortSchema),
});

export type GlpImport = z.infer<typeof glpImportSchema>;

/** Querversatz des GLP-Ankers gegenüber Anschluss A in mm (siehe Kopfkommentar). */
export const glpAnchorOffsetMm: Readonly<Record<string, number>> = { '24611': 53.04 };
export const glpDefaultAnchorOffsetMm = 10.97;

/** GLP-Quellport → Katalog-Anschluss, wo die Reihenfolge nicht der Katalog-Reihenfolge folgt. */
export const glpPortOrder: Readonly<Record<string, readonly string[]>> = {
  '24624': ['B', 'C', 'A', 'D'],
};

/** Artikel, deren GLP-Anker nicht als Lage taugt: Lage aus den geprüften Nachbarn eingepasst. */
export const glpFittedArticles: ReadonlySet<string> = new Set(['24624']);

export interface GlpFit {
  pieceId: string;
  rotationDeg: number;
  maxGapMm: number;
  maxAngleDeg: number;
}

export interface ConnectionCheck {
  a: PortRef;
  b: PortRef;
  gapMm: number | null;
  angleDeg: number | null;
}

export interface GlpImportReport {
  pieceCount: number;
  connectionCount: number;
  /** Verbindungen mit beidseitig bekannter Geometrie. */
  checkedConnections: number;
  maxGapMm: number;
  maxAngleDeg: number;
  /** Verbindungen über der Toleranz (sollte leer sein). */
  deviations: ConnectionCheck[];
  /** Prellböcke, die wegen umgekehrter GLP-Nummerierung gedreht eingesetzt wurden. */
  reversedBufferIds: string[];
  /** Stücke mit nur abgeleiteten Anschlüssen. */
  hypothesisPieceIds: string[];
  /** Stücke, deren Lage in die Nachbarn eingepasst wurde, mit Restabweichung. */
  fits: GlpFit[];
  openEnds: PortRef[];
  /** Verschiebung, mit der der Gleisplan auf der Grundfläche zentriert wurde. */
  shiftMm: Point;
  assumptions: string[];
}

export interface GlpImportResult {
  content: LayoutContent;
  report: GlpImportReport;
}

/** Anschluss-ID für Stücke ohne Katalog-Anschlüsse: A, B, C … in Quellport-Reihenfolge. */
function derivedPortId(sourcePort: number): string {
  return String.fromCharCode(65 + sourcePort);
}

function anchorOffset(articleNumber: string): number {
  return glpAnchorOffsetMm[articleNumber] ?? glpDefaultAnchorOffsetMm;
}

/** Lage (Anschluss A und Drehung) eines GLP-Elements aus Anker (mm) und GLP-Winkel. */
export function glpPieceOrigin(
  articleNumber: string,
  anchorMm: Point,
  glpAngleDeg: number,
): Point & { rotationDeg: number } {
  const rotationDeg = normalizeDeg(-glpAngleDeg);
  const origin = transformPoint(
    { x: 0, y: anchorOffset(articleNumber) },
    { ...anchorMm, rotationDeg },
  );
  return { ...origin, rotationDeg };
}

export function importGlpLayout(raw: unknown, system: TrackSystem): GlpImportResult {
  const source = glpImportSchema.parse(raw);
  if (source.trackSystem !== system.id) {
    throw new Error(`Importdatei gehört zu ${source.trackSystem}, nicht zu ${system.id}`);
  }
  // Prellböcke, deren offenes Ende (openEnds) laut Quellport auf der Anschlussseite A läge, sind in
  // GLP umgekehrt nummeriert: Sie werden um 180° gedreht eingesetzt und ihre Ports getauscht.
  const reversedBuffers = new Set(
    source.openEnds
      .filter(({ pieceId, sourcePort }) => {
        const piece = source.pieces.find((candidate) => candidate.id === pieceId);
        const item = piece && system.byArticle.get(piece.articleNumber);
        return item?.type === 'buffer' && item.connections[sourcePort]?.connectable !== false;
      })
      .map(({ pieceId }) => pieceId),
  );
  const portIdOf = (pieceId: string, sourcePort: number): string | null => {
    const piece = source.pieces.find((candidate) => candidate.id === pieceId);
    const item = piece && system.byArticle.get(piece.articleNumber);
    if (!item) return null;
    const order = glpPortOrder[item.articleNumber];
    if (order) return order[sourcePort] ?? null;
    const ports = reversedBuffers.has(pieceId) ? [...item.connections].reverse() : item.connections;
    return ports[sourcePort]?.id ?? null;
  };
  const resolvePort = (pieceId: string, sourcePort: number): string =>
    portIdOf(pieceId, sourcePort) ?? derivedPortId(sourcePort);

  // 1. Lage aller Stücke mit Katalog-Anschlüssen.
  const pieces: TrackPiece[] = source.pieces.map((entry) => {
    const item = system.byArticle.get(entry.articleNumber);
    if (!item) throw new Error(`${entry.id}: Artikel ${entry.articleNumber} fehlt im Katalog`);
    const { rotationDeg, ...origin } = glpPieceOrigin(
      entry.articleNumber,
      entry.estimatedAnchorMm,
      entry.sourcePose.angle,
    );
    if (reversedBuffers.has(entry.id)) {
      const end = item.connections.find((port) => port.connectable === false);
      if (!end) throw new Error(`${entry.id}: Prellbock ohne Endpunkt im Katalog`);
      const flipped = transformPoint(end, { ...origin, rotationDeg });
      return {
        id: entry.id,
        articleNumber: entry.articleNumber,
        ...flipped,
        rotationDeg: normalizeDeg(rotationDeg + 180),
        clearanceMm: 0,
      };
    }
    return {
      id: entry.id,
      articleNumber: entry.articleNumber,
      ...origin,
      rotationDeg,
      clearanceMm: 0,
    };
  });
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));

  // 1b. Lage eingepasster Artikel aus den Anschlüssen der (nicht selbst eingepassten) Nachbarn.
  const fits: GlpFit[] = [];
  for (const entry of source.pieces) {
    const item = system.byArticle.get(entry.articleNumber);
    const piece = byId.get(entry.id);
    if (!item || !piece || !glpFittedArticles.has(entry.articleNumber)) continue;
    if (item.connections.length === 0) continue;
    const local: DirectedPoint[] = [];
    const target: DirectedPoint[] = [];
    for (const { from, to } of source.connections) {
      const [mine, other] =
        from.pieceId === entry.id ? [from, to] : to.pieceId === entry.id ? [to, from] : [];
      if (!mine || !other) continue;
      const neighbourEntry = source.pieces.find((candidate) => candidate.id === other.pieceId);
      const neighbour = byId.get(other.pieceId);
      if (!neighbour || !neighbourEntry || glpFittedArticles.has(neighbourEntry.articleNumber))
        continue;
      const port = item.connections.find(
        (candidate) => candidate.id === resolvePort(entry.id, mine.sourcePort),
      );
      const otherPortId = resolvePort(other.pieceId, other.sourcePort);
      const world = piecePorts(neighbour, system).find((p) => p.ref.portId === otherPortId);
      if (!port || !world) continue;
      local.push(port);
      target.push({ x: world.x, y: world.y, headingDeg: normalizeDeg(world.headingDeg + 180) });
    }
    if (local.length < 2) continue;
    const fit = fitPorts(local, target);
    Object.assign(piece, { x: fit.pose.x, y: fit.pose.y, rotationDeg: fit.pose.rotationDeg });
    fits.push({
      pieceId: entry.id,
      rotationDeg: roundMm(fit.pose.rotationDeg, 2),
      maxGapMm: roundMm(fit.maxGapMm),
      maxAngleDeg: roundMm(fit.maxAngleDeg),
    });
  }

  // 2. Stücke ohne Katalog-Anschlüsse: Anschlüsse aus den verbundenen Nachbarn ableiten.
  const hypothesisPieceIds: string[] = [];
  for (const entry of source.pieces) {
    const item = system.byArticle.get(entry.articleNumber);
    if (!item || item.connections.length > 0) continue;
    const derived = deriveFromNeighbours(
      entry.id,
      entry.ports.length,
      source,
      byId,
      system,
      resolvePort,
    );
    const piece = byId.get(entry.id);
    if (!piece || !derived) continue;
    Object.assign(piece, derived);
    hypothesisPieceIds.push(entry.id);
  }

  // 3. Verbindungen übernehmen (keine Ergänzungen), Portnummern in Katalog-IDs übersetzen.
  const connections: TrackConnection[] = source.connections.map(({ from, to }) => {
    const a = { pieceId: from.pieceId, portId: resolvePort(from.pieceId, from.sourcePort) };
    const b = { pieceId: to.pieceId, portId: resolvePort(to.pieceId, to.sourcePort) };
    return { a, b };
  });

  // 4. Auf der Grundfläche zentrieren (GLP-Ursprung ist nicht die Plattenecke).
  const content0: LayoutContent = {
    name: source.name,
    notes: '',
    boardMm: source.boardMm,
    pieces,
    connections,
    locations: [],
    slots: [],
  };
  const bounds = boundsOf(content0.pieces.flatMap((piece) => piecePorts(piece, system)));
  const shiftMm = bounds
    ? {
        x: roundMm((source.boardMm.width - (bounds.maxX - bounds.minX)) / 2 - bounds.minX),
        y: roundMm((source.boardMm.height - (bounds.maxY - bounds.minY)) / 2 - bounds.minY),
      }
    : { x: 0, y: 0 };
  const content: LayoutContent = {
    ...content0,
    pieces: pieces.map((piece) => ({
      ...piece,
      x: roundMm(piece.x + shiftMm.x),
      y: roundMm(piece.y + shiftMm.y),
      rotationDeg: roundMm(piece.rotationDeg, 4),
    })),
  };

  // Verbindungen zu abgeleiteten Stücken sind per Konstruktion deckungsgleich und gelten nicht als geprüft.
  const hypothesis = new Set(hypothesisPieceIds);
  const checked = checkConnections(content, system).filter(
    (check) =>
      check.gapMm !== null && !hypothesis.has(check.a.pieceId) && !hypothesis.has(check.b.pieceId),
  );
  const report: GlpImportReport = {
    pieceCount: content.pieces.length,
    connectionCount: content.connections.length,
    checkedConnections: checked.length,
    maxGapMm: roundMm(Math.max(0, ...checked.map((check) => check.gapMm ?? 0))),
    maxAngleDeg: roundMm(Math.max(0, ...checked.map((check) => check.angleDeg ?? 0))),
    deviations: checked.filter((check) => (check.gapMm ?? 0) > 2 || (check.angleDeg ?? 0) > 1),
    reversedBufferIds: [...reversedBuffers],
    hypothesisPieceIds,
    fits,
    openEnds: source.openEnds.map(({ pieceId, sourcePort }) => ({
      pieceId,
      portId: resolvePort(pieceId, sourcePort),
    })),
    shiftMm,
    assumptions: [
      `GLP-Anker quer versetzt: ${glpDefaultAnchorOffsetMm} mm, linke Weiche 24611: ${glpAnchorOffsetMm['24611']} mm (aus den Verbindungen ermittelt).`,
      'GLP-Winkel gegen den Uhrzeigersinn; Quellport n = n-ter Katalog-Anschluss (DKW 24624: B, C, A, D).',
      ...fits.map(
        (fit) =>
          `${fit.pieceId}: Lage in die geprüften Nachbarn eingepasst (Drehung ${fit.rotationDeg}°, Rest ${fit.maxGapMm} mm / ${fit.maxAngleDeg}°).`,
      ),
      ...(reversedBuffers.size
        ? [
            `Prellböcke ${[...reversedBuffers].join(', ')} in GLP umgekehrt nummeriert (offenes Ende laut openEnds): gedreht eingesetzt.`,
          ]
        : []),
      `Lage auf der Grundfläche geschätzt: Gleisplan zentriert (Verschiebung ${shiftMm.x} / ${shiftMm.y} mm).`,
      ...(hypothesisPieceIds.length
        ? [
            `Anschlüsse von ${hypothesisPieceIds.join(', ')} nur aus den Nachbarn abgeleitet (keine Katalog-Geometrie).`,
          ]
        : []),
    ],
  };
  return { content, report };
}

/**
 * Anschlusslage eines Stücks ohne Katalog-Geometrie aus den Anschlüssen seiner Nachbarn.
 * Ursprung und Drehung werden an Quellport 0 ausgerichtet; Fahrwege bleiben unbekannt.
 */
function deriveFromNeighbours(
  pieceId: string,
  portCount: number,
  source: GlpImport,
  byId: Map<string, TrackPiece>,
  system: TrackSystem,
  resolvePort: (pieceId: string, sourcePort: number) => string,
): Pick<TrackPiece, 'x' | 'y' | 'rotationDeg' | 'derivedPorts'> | null {
  const world: ({ x: number; y: number; headingDeg: number } | undefined)[] = [];
  for (const { from, to } of source.connections) {
    const [mine, other] =
      from.pieceId === pieceId ? [from, to] : to.pieceId === pieceId ? [to, from] : [];
    if (!mine || !other) continue;
    const neighbour = byId.get(other.pieceId);
    if (!neighbour) continue;
    const portId = resolvePort(other.pieceId, other.sourcePort);
    const port = piecePorts(neighbour, system).find((candidate) => candidate.ref.portId === portId);
    if (!port) continue;
    world[mine.sourcePort] = {
      x: port.x,
      y: port.y,
      headingDeg: normalizeDeg(port.headingDeg + 180),
    };
  }
  const first = world[0];
  if (!first || world.filter(Boolean).length < portCount) return null;
  const pose = { x: first.x, y: first.y, rotationDeg: normalizeDeg(first.headingDeg - 180) };
  const ports: CatalogPort[] = world.map((port, index) => {
    if (!port) throw new Error(`${pieceId}: Anschluss ${index} ohne Nachbar`);
    const local = inversePoint(port, pose);
    return {
      id: derivedPortId(index),
      x: roundMm(local.x),
      y: roundMm(local.y),
      headingDeg: roundMm(normalizeDeg(port.headingDeg - pose.rotationDeg), 2),
    };
  });
  return { ...pose, derivedPorts: { ports, source: 'aus GLP-Nachbarn abgeleitet' } };
}

export function checkConnections(content: LayoutContent, system: TrackSystem): ConnectionCheck[] {
  const ports = new Map(
    content.pieces
      .flatMap((piece) => piecePorts(piece, system))
      .map((port) => [`${port.ref.pieceId}:${port.ref.portId}`, port]),
  );
  return content.connections.map(({ a, b }) => {
    const portA = ports.get(`${a.pieceId}:${a.portId}`);
    const portB = ports.get(`${b.pieceId}:${b.portId}`);
    if (!portA || !portB) return { a, b, gapMm: null, angleDeg: null };
    return {
      a,
      b,
      gapMm: roundMm(distance(portA, portB)),
      angleDeg: roundMm(oppositionError(portA.headingDeg, portB.headingDeg)),
    };
  });
}
