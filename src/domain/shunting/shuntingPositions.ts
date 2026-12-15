// Rangierpositionen (Entscheidung 15.12.2026): weichenfreie Abschnitte ohne Standort, in die
// mindestens der kürzeste Wagen passt. Sie gehören nicht zur Aufstellung und sind nie
// Auftragsziel, dürfen aber zwischendurch belegt werden, im Rangiermodell und beim Erfassen eines
// Zwischenstands. Für die Anzeige werden sie als abgeleitete Standorte dargestellt.
import type { LayoutContent, LayoutLocation } from '../track/layout';
import { shuntingPositionOf, type ShuntingModel } from './state';

/** Rangierpositionen als abgeleitete Standorte (nur Anzeige, nie gespeichert). */
export function shuntingLocations(model: ShuntingModel): LayoutLocation[] {
  const result: LayoutLocation[] = [];
  for (const [id] of model.network.shuntingPositions) {
    const info = shuntingPositionOf(model, id);
    const segment = info
      ? model.network.segments[model.network.segmentIndex.get(info.segmentId) ?? -1]
      : undefined;
    if (!segment) continue;
    result.push({
      id,
      name: `Rangierposition ${result.length + 1}`,
      pieceIds: [...segment.pieceIds],
      accessPort: segment.ends.a,
      capacityHint: null,
      imageKey: null,
      allowLocomotives: true,
      allowWagons: true,
      shuntingPosition: true,
    });
  }
  return result;
}

/** Anlage samt Rangierpositionen (für Gleisplan und Prüfung beim Erfassen). */
export function withShuntingPositions(content: LayoutContent, model: ShuntingModel): LayoutContent {
  return { ...content, locations: [...content.locations, ...shuntingLocations(model)] };
}
