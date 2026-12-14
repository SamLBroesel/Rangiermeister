// Prüfung der Anschlussgeometrie eines Artikels gegen eine GLP-Prüfgruppe
// (data/track-systems/*/validation/reference-data.json): ein zentrales Element, an dessen
// Anschlüssen geprüfte Referenzgleise liegen. Die Referenzgleise werden mit der beim Timesaver
// ermittelten Konvention gesetzt (glpPieceOrigin); der Artikel wird ohne Annahme über seinen
// eigenen Anker eingepasst. Gesucht wird die Zuordnung (je Referenzgleis ein Ende, Reihenfolge der
// Anschlüsse) mit der kleinsten größten Abweichung.
import { normalizeDeg, transformPoint } from '../geometry';
import type { CatalogItem, TrackSystem } from './catalog';
import { glpPieceOrigin } from './glpImport';
import { fitPorts, type DirectedPoint, type PortFit } from './portFit';

export interface GlpRecord {
  index: number;
  x: number;
  y: number;
  angleRaw: number;
  articleNumber: string;
}

export interface GlpReferenceGroup {
  articleNumber: string;
  central: GlpRecord;
  references: GlpRecord[];
}

export interface GroupVerification extends PortFit {
  /** assignment[i] = Referenz-Datensatz, an dessen Ende Katalog-Anschluss i liegt. */
  assignment: { portId: string; referenceIndex: number }[];
}

/** Weltanschlüsse eines Referenzgleises; Richtung = erwartete Richtung des Gegenanschlusses. */
export function referencePorts(
  record: GlpRecord,
  system: TrackSystem,
  scaleMmPerUnit: number,
): DirectedPoint[] {
  const item = system.byArticle.get(record.articleNumber);
  if (!item) throw new Error(`Referenzartikel ${record.articleNumber} fehlt im Katalog.`);
  const pose = glpPieceOrigin(
    record.articleNumber,
    { x: record.x * scaleMmPerUnit, y: record.y * scaleMmPerUnit },
    record.angleRaw,
  );
  return item.connections
    .filter((port) => port.connectable !== false)
    .map((port) => ({
      ...transformPoint(port, pose),
      headingDeg: normalizeDeg(port.headingDeg + pose.rotationDeg + 180),
    }));
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, index) =>
    permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  );
}

export function verifyAgainstGroup(
  item: CatalogItem,
  group: GlpReferenceGroup,
  system: TrackSystem,
  scaleMmPerUnit: number,
): GroupVerification {
  const ports = item.connections.filter((port) => port.connectable !== false);
  if (group.references.length !== ports.length) {
    throw new Error(
      `${item.articleNumber}: ${ports.length} Anschlüsse, aber ${group.references.length} Referenzgleise.`,
    );
  }
  const candidates = group.references.map((record) =>
    referencePorts(record, system, scaleMmPerUnit),
  );
  let best: GroupVerification | null = null;
  for (const order of permutations(candidates.map((_, index) => index))) {
    // Je Referenzgleis eines seiner Enden (alle Kombinationen).
    const combinations = 1 << ports.length;
    for (let mask = 0; mask < combinations; mask++) {
      const target = order.map((referenceIndex, i) => {
        const ends = candidates[referenceIndex] ?? [];
        return ends[(mask >> i) & 1] ?? ends[0];
      });
      if (target.some((point) => !point)) continue;
      const fit = fitPorts(ports, target as DirectedPoint[]);
      if (!best || fit.maxGapMm < best.maxGapMm) {
        best = {
          ...fit,
          assignment: ports.map((port, i) => ({
            portId: port.id,
            referenceIndex: group.references[order[i] ?? 0]?.index ?? -1,
          })),
        };
      }
    }
  }
  if (!best) throw new Error(`${item.articleNumber}: keine Zuordnung möglich.`);
  return best;
}
