// Standorte und Stellplätze einer Anlage (reine Funktionen). Ein Gleisstück gehört höchstens zu
// einem Standort; Stellplätze gehören zu einem Standort und werden mit ihm entfernt.
import { createId } from '../entity';
import type {
  LayoutContent,
  LayoutLocation,
  LayoutSlot,
  LocationPurpose,
  SlotRole,
} from './layout';

/**
 * Welche Fahrzeugarten an einem Standort stehen dürfen. Ausdrückliche Optionen gelten immer; bei
 * älteren Anlagen ohne Optionen zählen die früheren Stellplatzrollen (ohne Stellplätze: nur Wagen).
 */
export function locationAllows(
  content: LayoutContent,
  location: LayoutLocation,
): { wagons: boolean; locomotives: boolean } {
  const legacy = content.slots.filter((slot) => slot.locationId === location.id);
  return {
    wagons: location.allowWagons ?? (legacy.length === 0 || legacy.some((s) => s.role === 'wagon')),
    locomotives: location.allowLocomotives ?? legacy.some((s) => s.role === 'locomotive'),
  };
}

/** Im Betriebstag verwendbare Standorte (ohne in der Aufstellung abgewählte). */
export function openLocations(content: LayoutContent): LayoutLocation[] {
  return content.locations.filter((location) => !location.closed);
}

/** Schnappschuss für einen Betriebstag: abgewählte Standorte als gesperrt markieren. */
export function closeLocations(
  content: LayoutContent,
  locationIds: readonly string[],
): LayoutContent {
  const closed = new Set(locationIds);
  return {
    ...content,
    locations: content.locations.map((location) => {
      const next = { ...location };
      delete next.closed;
      return closed.has(location.id) ? { ...next, closed: true } : next;
    }),
  };
}

export function addLocation(
  content: LayoutContent,
  name: string,
  pieceIds: readonly string[],
  id: string = createId(),
): { content: LayoutContent; locationId: string } {
  const taken = new Set(content.locations.flatMap((location) => location.pieceIds));
  const location: LayoutLocation = {
    id,
    name: name.trim(),
    pieceIds: pieceIds.filter((pieceId) => !taken.has(pieceId)),
    accessPort: null,
    capacityHint: null,
    imageKey: null,
    allowLocomotives: false,
    allowWagons: true,
  };
  return { content: { ...content, locations: [...content.locations, location] }, locationId: id };
}

export function updateLocation(
  content: LayoutContent,
  locationId: string,
  patch: Partial<Omit<LayoutLocation, 'id' | 'pieceIds'>>,
): LayoutContent {
  return {
    ...content,
    locations: content.locations.map((location) =>
      location.id === locationId ? { ...location, ...patch } : location,
    ),
  };
}

/** Setzt die fachliche Funktion; null = allgemein (Feld entfällt). */
export function setLocationPurpose(
  content: LayoutContent,
  locationId: string,
  purpose: LocationPurpose | null,
): LayoutContent {
  return {
    ...content,
    locations: content.locations.map((location) => {
      if (location.id !== locationId) return location;
      const { purpose: _old, ...rest } = location;
      void _old;
      return purpose ? { ...rest, purpose } : rest;
    }),
  };
}

/** Ordnet Gleise einem Standort zu und entfernt sie dabei aus anderen Standorten. */
export function assignPieces(
  content: LayoutContent,
  locationId: string,
  pieceIds: readonly string[],
): LayoutContent {
  const ids = new Set(pieceIds);
  return {
    ...content,
    locations: content.locations.map((location) => {
      if (location.id === locationId) {
        return { ...location, pieceIds: [...new Set([...location.pieceIds, ...pieceIds])] };
      }
      const kept = location.pieceIds.filter((id) => !ids.has(id));
      return kept.length === location.pieceIds.length
        ? location
        : {
            ...location,
            pieceIds: kept,
            accessPort:
              location.accessPort && ids.has(location.accessPort.pieceId)
                ? null
                : location.accessPort,
          };
    }),
  };
}

export function unassignPieces(
  content: LayoutContent,
  locationId: string,
  pieceIds: readonly string[],
): LayoutContent {
  const ids = new Set(pieceIds);
  return {
    ...content,
    locations: content.locations.map((location) =>
      location.id === locationId
        ? {
            ...location,
            pieceIds: location.pieceIds.filter((id) => !ids.has(id)),
            accessPort:
              location.accessPort && ids.has(location.accessPort.pieceId)
                ? null
                : location.accessPort,
          }
        : location,
    ),
  };
}

export function removeLocation(content: LayoutContent, locationId: string): LayoutContent {
  return {
    ...content,
    locations: content.locations.filter((location) => location.id !== locationId),
    slots: content.slots.filter((slot) => slot.locationId !== locationId),
  };
}

export function addSlot(
  content: LayoutContent,
  locationId: string,
  role: SlotRole,
  offsetMm: number,
  id: string = createId(),
): LayoutContent {
  const index = content.slots.filter((slot) => slot.locationId === locationId).length + 1;
  const slot: LayoutSlot = {
    id,
    locationId,
    index,
    offsetMm: Math.max(0, Math.round(offsetMm)),
    role,
  };
  return { ...content, slots: [...content.slots, slot] };
}

export function removeSlot(content: LayoutContent, slotId: string): LayoutContent {
  const removed = content.slots.find((slot) => slot.id === slotId);
  if (!removed) return content;
  // Positionen innerhalb des Standorts lückenlos neu nummerieren.
  let index = 0;
  const slots = content.slots
    .filter((slot) => slot.id !== slotId)
    .map((slot) => (slot.locationId === removed.locationId ? { ...slot, index: ++index } : slot));
  return { ...content, slots };
}
