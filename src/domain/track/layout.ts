// Anlagenmodell. Geometrie (Lage der Gleisstücke) und Topologie (ausdrückliche Verbindungen
// zwischen Anschlüssen) werden getrennt gespeichert (docs/UI-Konzept.md); der Gleisgraph mit
// Knoten, Kanten und Weichen wird daraus abgeleitet (topology.ts).
import type { EntityMeta } from '../entity';
import type { CatalogPort } from './catalog';

export const layoutSchemaVersion = 1;

export interface PortRef {
  pieceId: string;
  portId: string;
}

/** Abweichende Anschlussgeometrie für ein einzelnes Stück, z. B. eine Import-Hypothese. */
export interface DerivedPorts {
  ports: CatalogPort[];
  /** Herkunft, sichtbar im Inspector; abgeleitete Geometrie ist nie verifiziert. */
  source: string;
}

export interface TrackPiece {
  /** Innerhalb der Anlage eindeutig und stabil (z. B. „G01“). */
  id: string;
  articleNumber: string;
  /** Weltlage des Katalog-Ursprungs (Anschluss A) und Drehung im Uhrzeigersinn. */
  x: number;
  y: number;
  rotationDeg: number;
  /** Freihaltebereich an den Enden (Grenzzeichen), reduziert später die nutzbare Länge. */
  clearanceMm: number;
  derivedPorts?: DerivedPorts;
}

export interface TrackConnection {
  a: PortRef;
  b: PortRef;
}

export interface LayoutLocation {
  id: string;
  name: string;
  /** Gleisstücke, aus denen der Standort besteht. */
  pieceIds: string[];
  /** Zufahrtsseite: Position 1 („vorderster Wagen“) liegt an diesem Anschluss. */
  accessPort: PortRef | null;
  capacityHint: number | null;
  /** Schlüssel einer mitgelieferten Standortgrafik (branding/locations), optional. */
  imageKey: string | null;
  /** Fachliche Funktion für Lokeigenschaften (Kurze Reichweite, Ölverlust); fehlt = allgemein. */
  purpose?: LocationPurpose;
  /** Dürfen hier Loks stehen? Fehlt = aus alten Stellplätzen abgeleitet (siehe locationAllows). */
  allowLocomotives?: boolean;
  /** Dürfen hier Wagen stehen? Fehlt = aus alten Stellplätzen abgeleitet (siehe locationAllows). */
  allowWagons?: boolean;
  /** Übergabegleis: hier kommen Wagen an (Ereignis Ankunft) und werden abgeholt (Abholung). */
  transferTrack?: boolean;
  /**
   * Nur im Anlagen-Schnappschuss eines Betriebstags (und daraus gespeicherter Szenarien): in der
   * Aufstellung abgewählt und im Spiel quasi nicht vorhanden, also kein Ziel, nicht befahrbar,
   * keine Fahrzeuge. In der Anlage selbst nie gesetzt.
   */
  closed?: boolean;
  /**
   * Abgeleitete Rangierposition (weichenfreier Abschnitt ohne Standort) nur für die Anzeige beim
   * Erfassen eines Zwischenstands; nie in einer Anlage gespeichert, nie Auftragsziel.
   */
  shuntingPosition?: boolean;
}

export type LocationPurpose = 'siding' | 'engineShed';

export const locationPurposeLabels: Record<LocationPurpose | 'general', string> = {
  general: 'Allgemein',
  siding: 'Anschlussgleis',
  engineShed: 'Lokschuppen',
};

export type SlotRole = 'wagon' | 'locomotive';

/**
 * Veraltet: feste Stellplätze werden nicht mehr vergeben. Das Feld bleibt nur erhalten, damit
 * ältere Anlagen lesbar bleiben; Positionen ergeben sich dynamisch aus den Längen.
 */
export interface LayoutSlot {
  id: string;
  locationId: string;
  index: number;
  /** Abstand ab Zufahrtsseite des Standorts. */
  offsetMm: number;
  role: SlotRole;
}

export type LayoutStatus = 'draft' | 'released';

export type LayoutOrigin =
  | { kind: 'new' }
  | { kind: 'copy'; sourceId: string; sourceName: string }
  | { kind: 'import'; source: string };

export interface BoardSize {
  width: number;
  height: number;
}

export interface Layout extends EntityMeta {
  name: string;
  notes: string;
  trackSystemId: string;
  boardMm: BoardSize;
  pieces: TrackPiece[];
  connections: TrackConnection[];
  locations: LayoutLocation[];
  slots: LayoutSlot[];
  status: LayoutStatus;
  origin: LayoutOrigin;
}

/** Bearbeitbarer Inhalt einer Anlage (ohne Verwaltungsfelder) – Gegenstand von Rückgängig/Wiederholen. */
export type LayoutContent = Pick<
  Layout,
  'name' | 'notes' | 'boardMm' | 'pieces' | 'connections' | 'locations' | 'slots'
>;

export function contentOf(layout: Layout): LayoutContent {
  const { name, notes, boardMm, pieces, connections, locations, slots } = layout;
  return { name, notes, boardMm, pieces, connections, locations, slots };
}

export function samePort(a: PortRef, b: PortRef): boolean {
  return a.pieceId === b.pieceId && a.portId === b.portId;
}

export function portKey(ref: PortRef): string {
  return `${ref.pieceId}:${ref.portId}`;
}

/** Nächste freie Stück-ID nach dem Muster G01, G02 … */
export function nextPieceId(pieces: readonly TrackPiece[]): string {
  const numbers = pieces
    .map((piece) => /^G(\d+)$/.exec(piece.id)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number);
  const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
  return `G${String(next).padStart(2, '0')}`;
}

export function emptyContent(name: string, boardMm: BoardSize): LayoutContent {
  return { name, notes: '', boardMm, pieces: [], connections: [], locations: [], slots: [] };
}
