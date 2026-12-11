// Mitgelieferte Gleissysteme. Weitere Systeme: Ordner unter data/track-systems anlegen und hier
// eintragen; Geometrie, Ports und Fahrwege kommen ausschließlich aus dem jeweiligen Katalog.
import maerklinCCatalog from '../../data/track-systems/maerklin-c/catalog.json';
import { createTrackSystem, type TrackSystem } from '../domain/track/catalog';

export const trackSystems: readonly TrackSystem[] = [
  createTrackSystem('maerklin-c', 'Märklin C-Gleis (H0)', maerklinCCatalog),
];

export function findTrackSystem(id: string): TrackSystem | undefined {
  return trackSystems.find((system) => system.id === id);
}

export function requireTrackSystem(id: string): TrackSystem {
  const system = findTrackSystem(id);
  if (!system) throw new Error(`Unbekanntes Gleissystem: ${id}`);
  return system;
}
