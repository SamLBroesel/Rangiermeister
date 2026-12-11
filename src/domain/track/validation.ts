// Validierung einer Anlage. Fehler verhindern die Freigabe; Hinweise betreffen die Spielbereitschaft
// oder mögliche Versehen. Nicht verifizierte Gleisgeometrie wird nie freigegeben (CLAUDE.md).
import { distance, oppositionError, roundMm } from '../geometry';
import { isVerifiedGeometry, type TrackSystem } from './catalog';
import { portKey, type LayoutContent, type PortRef } from './layout';
import {
  catalogItemOf,
  connectionToleranceDeg,
  connectionToleranceMm,
  openPorts,
  piecePorts,
  portsMatch,
  type WorldPort,
} from './placement';
import { locationGeometry } from './locationGeometry';
import { connectedComponents } from './topology';

export type IssueSeverity = 'error' | 'warning';

export type IssueCode =
  | 'empty'
  | 'unknownArticle'
  | 'unverifiedGeometry'
  | 'danglingConnection'
  | 'portUsedTwice'
  | 'connectionMismatch'
  | 'openEnd'
  | 'coincidentUnlinked'
  | 'disconnected'
  | 'outsideBoard'
  | 'locationEmpty'
  | 'locationUnknownPiece'
  | 'pieceInTwoLocations'
  | 'duplicateLocationName'
  | 'noLocations'
  | 'noLocomotiveSlot'
  | 'slotUnknownLocation'
  | 'locationGeometry'
  | 'slotOutOfRange'
  | 'locationNoSlots';

export interface ValidationIssue {
  severity: IssueSeverity;
  code: IssueCode;
  message: string;
  pieceIds: string[];
  ports: PortRef[];
}

export interface ValidationResult {
  issues: ValidationIssue[];
  errorCount: number;
  warningCount: number;
  /** Freigabe nur ohne Fehler. */
  canRelease: boolean;
}

function issue(
  severity: IssueSeverity,
  code: IssueCode,
  message: string,
  pieceIds: string[] = [],
  ports: PortRef[] = [],
): ValidationIssue {
  return { severity, code, message, pieceIds, ports };
}

function describePort(ref: PortRef): string {
  return `${ref.pieceId}/${ref.portId}`;
}

export function validateLayout(content: LayoutContent, system: TrackSystem): ValidationResult {
  const issues: ValidationIssue[] = [];
  const pieceIds = new Set(content.pieces.map((piece) => piece.id));

  if (content.pieces.length === 0) {
    issues.push(issue('error', 'empty', 'Die Anlage enthält noch keine Gleise.'));
  }

  const worldPorts = new Map<string, WorldPort>();
  for (const piece of content.pieces) {
    const item = catalogItemOf(piece, system);
    if (!item) {
      issues.push(
        issue(
          'error',
          'unknownArticle',
          `${piece.id}: Artikel ${piece.articleNumber} ist nicht im Katalog.`,
          [piece.id],
        ),
      );
      continue;
    }
    if (piece.derivedPorts || !isVerifiedGeometry(item)) {
      const reason = piece.derivedPorts
        ? `Anschlüsse nur abgeleitet (${piece.derivedPorts.source})`
        : item.geometryStatus === 'review'
          ? 'Geometrie im Katalog noch in Prüfung'
          : 'Geometrie im Katalog nicht freigegeben';
      issues.push(
        issue(
          'error',
          'unverifiedGeometry',
          `${piece.id} (${item.articleNumber} ${item.name}): ${reason}. Keine Freigabe möglich.`,
          [piece.id],
        ),
      );
    }
    for (const port of piecePorts(piece, system)) worldPorts.set(portKey(port.ref), port);
  }

  const usage = new Map<string, number>();
  for (const { a, b } of content.connections) {
    const portA = worldPorts.get(portKey(a));
    const portB = worldPorts.get(portKey(b));
    for (const ref of [a, b]) usage.set(portKey(ref), (usage.get(portKey(ref)) ?? 0) + 1);
    if (!portA || !portB) {
      const missing = [a, b].filter((ref) => !worldPorts.has(portKey(ref)));
      issues.push(
        issue(
          'error',
          'danglingConnection',
          `Verbindung ${describePort(a)} – ${describePort(b)} verweist auf einen fehlenden Anschluss (${missing.map(describePort).join(', ')}).`,
          [a.pieceId, b.pieceId].filter((id) => pieceIds.has(id)),
          [a, b],
        ),
      );
      continue;
    }
    if (!portsMatch(portA, portB)) {
      const gap = roundMm(distance(portA, portB), 1);
      const angle = roundMm(oppositionError(portA.headingDeg, portB.headingDeg), 1);
      issues.push(
        issue(
          'error',
          'connectionMismatch',
          `Verbindung ${describePort(a)} – ${describePort(b)} passt geometrisch nicht: ${gap} mm Versatz, ${angle}° Knick (zulässig ${connectionToleranceMm} mm, ${connectionToleranceDeg}°).`,
          [a.pieceId, b.pieceId],
          [a, b],
        ),
      );
    }
  }
  for (const [key, count] of usage) {
    if (count < 2) continue;
    const port = worldPorts.get(key);
    if (!port) continue;
    issues.push(
      issue(
        'error',
        'portUsedTwice',
        `Anschluss ${describePort(port.ref)} ist mehrfach verbunden.`,
        [port.ref.pieceId],
        [port.ref],
      ),
    );
  }

  const open = openPorts(content, system);
  const reported = new Set<string>();
  for (const port of open) {
    if (reported.has(portKey(port.ref))) continue;
    const partner = open.find(
      (other) => other.ref.pieceId !== port.ref.pieceId && portsMatch(port, other),
    );
    if (partner) {
      reported.add(portKey(port.ref));
      reported.add(portKey(partner.ref));
      issues.push(
        issue(
          'error',
          'coincidentUnlinked',
          `${describePort(port.ref)} und ${describePort(partner.ref)} liegen aufeinander, sind aber nicht verbunden.`,
          [port.ref.pieceId, partner.ref.pieceId],
          [port.ref, partner.ref],
        ),
      );
      continue;
    }
    issues.push(
      issue(
        'error',
        'openEnd',
        `Offenes Gleisende ${describePort(port.ref)}: verbinden oder mit einem Prellbock abschließen.`,
        [port.ref.pieceId],
        [port.ref],
      ),
    );
  }

  const components = connectedComponents(content);
  if (components.length > 1) {
    issues.push(
      issue(
        'warning',
        'disconnected',
        `Die Anlage besteht aus ${components.length} getrennten Gleisgruppen. Fahrzeuge können nicht zwischen ihnen wechseln.`,
        components.slice(1).flat(),
      ),
    );
  }

  const outside = content.pieces.filter((piece) =>
    piecePorts(piece, system).some(
      (port) =>
        port.x < 0 ||
        port.y < 0 ||
        port.x > content.boardMm.width ||
        port.y > content.boardMm.height,
    ),
  );
  if (outside.length) {
    issues.push(
      issue(
        'warning',
        'outsideBoard',
        `${outside.length} Gleisstück(e) liegen außerhalb der Grundfläche ${content.boardMm.width} × ${content.boardMm.height} mm.`,
        outside.map((piece) => piece.id),
      ),
    );
  }

  validateLocations(content, system, pieceIds, issues);

  const errorCount = issues.filter((entry) => entry.severity === 'error').length;
  return {
    issues,
    errorCount,
    warningCount: issues.length - errorCount,
    canRelease: errorCount === 0,
  };
}

function validateLocations(
  content: LayoutContent,
  system: TrackSystem,
  pieceIds: Set<string>,
  issues: ValidationIssue[],
): void {
  if (content.locations.length === 0) {
    issues.push(
      issue(
        'warning',
        'noLocations',
        'Noch keine Standorte festgelegt. Für den Spielbetrieb werden Standorte benötigt.',
      ),
    );
  }
  const owner = new Map<string, string>();
  const names = new Map<string, number>();
  for (const location of content.locations) {
    const label = location.name.trim() || 'Unbenannter Standort';
    names.set(label.toLowerCase(), (names.get(label.toLowerCase()) ?? 0) + 1);
    if (location.pieceIds.length === 0) {
      issues.push(
        issue('error', 'locationEmpty', `Standort „${label}“ ist keinem Gleis zugeordnet.`),
      );
    }
    for (const id of location.pieceIds) {
      if (!pieceIds.has(id)) {
        issues.push(
          issue(
            'error',
            'locationUnknownPiece',
            `Standort „${label}“ verweist auf das fehlende Gleis ${id}.`,
          ),
        );
        continue;
      }
      const other = owner.get(id);
      if (other) {
        issues.push(
          issue(
            'error',
            'pieceInTwoLocations',
            `Gleis ${id} gehört zu „${other}“ und „${label}“.`,
            [id],
          ),
        );
      } else {
        owner.set(id, label);
      }
    }
  }
  // Länge und Zufahrt: nur für Standorte ohne die obigen Grundfehler sinnvoll.
  for (const location of content.locations) {
    if (location.pieceIds.length === 0 || location.pieceIds.some((id) => !pieceIds.has(id)))
      continue;
    const label = location.name.trim() || 'Unbenannter Standort';
    const geometry = locationGeometry(content, system, location);
    const slots = content.slots.filter((slot) => slot.locationId === location.id);
    if (geometry.status === 'invalid') {
      issues.push(issue('error', 'locationGeometry', geometry.message, geometry.pieceIds));
    } else {
      for (const slot of slots) {
        if (slot.offsetMm >= geometry.usableMm) {
          issues.push(
            issue(
              'error',
              'slotOutOfRange',
              `Stellplatz ${slot.index} von „${label}“ liegt bei ${slot.offsetMm} mm, die Nutzlänge ist nur ${geometry.usableMm} mm.`,
              location.pieceIds,
            ),
          );
        }
      }
    }
    if (slots.length === 0) {
      issues.push(
        issue(
          'warning',
          'locationNoSlots',
          `„${label}“ hat noch keine Stellplätze.`,
          location.pieceIds,
        ),
      );
    }
  }
  for (const [name, count] of names) {
    if (count > 1) {
      issues.push(
        issue(
          'warning',
          'duplicateLocationName',
          `Der Standortname „${name}“ ist mehrfach vergeben.`,
        ),
      );
    }
  }
  const locationIds = new Set(content.locations.map((location) => location.id));
  for (const slot of content.slots) {
    if (!locationIds.has(slot.locationId)) {
      issues.push(
        issue(
          'error',
          'slotUnknownLocation',
          'Ein Stellplatz verweist auf einen gelöschten Standort.',
        ),
      );
    }
  }
  if (content.locations.length > 0 && !content.slots.some((slot) => slot.role === 'locomotive')) {
    issues.push(
      issue(
        'warning',
        'noLocomotiveSlot',
        'Noch kein Lokstellplatz festgelegt. Loks brauchen eigene Positionen.',
      ),
    );
  }
}
