// Gleiskatalog eines Gleissystems (data/track-systems/<id>/catalog.json). Die Katalogdaten sind die
// einzige Quelle der Gleisgeometrie; sie werden beim Laden geprüft, aber nie verändert.
import { z } from 'zod';

const portSchema = z.object({
  id: z.string().min(1),
  x: z.number(),
  y: z.number(),
  headingDeg: z.number(),
  /** false: interner Endpunkt (z. B. Prellbock END), nicht verbindbar. */
  connectable: z.boolean().optional(),
});

const routeSchema = z.object({
  fromPort: z.string(),
  toPort: z.string(),
  bidirectional: z.boolean().optional(),
  lengthMm: z.number().nonnegative(),
  requiredState: z.string().nullable(),
  centerline: z.array(z.tuple([z.number(), z.number()])).optional(),
});

export const trackTypes = [
  'straight',
  'curve',
  'turnout',
  'curvedTurnout',
  'crossing',
  'doubleSlip',
  'buffer',
  'transition',
  'turntable',
  'transfer',
] as const;

const catalogItemSchema = z.object({
  articleNumber: z.string().min(1),
  name: z.string(),
  type: z.enum(trackTypes),
  lengthMm: z.number().nullable(),
  radiusMm: z.number().nullable(),
  angleDeg: z.number().nullable(),
  geometryStatus: z.enum(['nominal', 'derived', 'review']),
  solverEnabled: z.boolean(),
  connections: z.array(portSchema),
  routes: z.array(routeSchema),
  icon: z.string(),
  note: z.string(),
});

export const trackCatalogSchema = z.object({
  schemaVersion: z.number(),
  manufacturer: z.string(),
  trackSystem: z.string(),
  gaugeMm: z.number(),
  coordinateSystem: z.string(),
  libraryVersion: z.string(),
  items: z.array(catalogItemSchema),
});

export type TrackType = (typeof trackTypes)[number];
export type CatalogPort = z.infer<typeof portSchema>;
export type CatalogRoute = z.infer<typeof routeSchema>;
export type CatalogItem = z.infer<typeof catalogItemSchema>;

export interface TrackSystem {
  /** Interne ID des Gleissystems, entspricht dem Ordnernamen unter data/track-systems. */
  id: string;
  label: string;
  gaugeMm: number;
  libraryVersion: string;
  items: readonly CatalogItem[];
  byArticle: ReadonlyMap<string, CatalogItem>;
}

export function createTrackSystem(id: string, label: string, raw: unknown): TrackSystem {
  const catalog = trackCatalogSchema.parse(raw);
  return {
    id,
    label,
    gaugeMm: catalog.gaugeMm,
    libraryVersion: catalog.libraryVersion,
    items: catalog.items,
    byArticle: new Map(catalog.items.map((item) => [item.articleNumber, item])),
  };
}

export function connectablePorts(item: CatalogItem): CatalogPort[] {
  return item.connections.filter((port) => port.connectable !== false);
}

/**
 * Darf das Element im Editor eingerastet und später für den Solver freigegeben werden?
 * Maßgeblich ist laut Katalog `solverEnabled`; „review“ ist nur Platzhalter ohne Geometrie.
 */
export function isVerifiedGeometry(item: CatalogItem): boolean {
  return item.solverEnabled && item.geometryStatus !== 'review' && item.connections.length > 0;
}

export function isSwitchType(type: TrackType): boolean {
  return (
    type === 'turnout' || type === 'curvedTurnout' || type === 'doubleSlip' || type === 'crossing'
  );
}

export const trackTypeLabels: Record<TrackType, string> = {
  straight: 'Gerade',
  curve: 'Bogen',
  turnout: 'Weiche',
  curvedTurnout: 'Bogenweiche',
  crossing: 'Kreuzung',
  doubleSlip: 'Doppelkreuzungsweiche',
  buffer: 'Prellbock',
  transition: 'Übergangsgleis',
  turntable: 'Drehscheibe',
  transfer: 'Schiebebühne',
};
