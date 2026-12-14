// Mittellinien der Standorte je Anlage zwischenspeichern (Darstellung des Aufstellplans).
import { locationPath, type LocationPath } from '../../../domain/setup/planGeometry';
import type { TrackSystem } from '../../../domain/track/catalog';
import type { LayoutContent } from '../../../domain/track/layout';

const cache = new WeakMap<LayoutContent, Map<string, LocationPath>>();

export function planGeometryFor(
  content: LayoutContent,
  system: TrackSystem,
): Map<string, LocationPath> {
  const cached = cache.get(content);
  if (cached) return cached;
  const paths = new Map<string, LocationPath>();
  for (const location of content.locations) {
    const path = locationPath(content, system, location);
    if (path) paths.set(location.id, path);
  }
  cache.set(content, paths);
  return paths;
}
