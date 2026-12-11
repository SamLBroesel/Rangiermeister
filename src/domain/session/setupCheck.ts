// Unabhängige Prüfung einer Aufstellung (ohne Kenntnis des Generators): eindeutige Fahrzeuge und
// Stellplätze, passende Rollen, keine Überlappung, keine Überlänge, Eigenschaften eindeutig.
import type { TrackSystem } from '../track/catalog';
import type { LayoutContent } from '../track/layout';
import { locationGeometry } from '../track/locationGeometry';
import type { Placement, SessionLocomotive, SessionVehicle } from './session';

export function checkPlacements(
  content: LayoutContent,
  system: TrackSystem,
  vehicles: readonly SessionVehicle[],
  placements: readonly Placement[],
  locomotives: readonly SessionLocomotive[] = [],
): string[] {
  const problems: string[] = [];
  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const seenVehicles = new Set<string>();
  const seenSlots = new Set<string>();
  for (const placement of placements) {
    const vehicle = byId.get(placement.vehicleId);
    const slot = content.slots.find((candidate) => candidate.id === placement.slotId);
    if (!vehicle) problems.push(`Unbekanntes Fahrzeug ${placement.vehicleId}.`);
    if (!slot) problems.push(`Unbekannter Stellplatz ${placement.slotId}.`);
    if (seenVehicles.has(placement.vehicleId))
      problems.push(`Fahrzeug ${vehicle?.name ?? placement.vehicleId} steht doppelt.`);
    if (seenSlots.has(placement.slotId))
      problems.push(`Stellplatz ${placement.slotId} ist doppelt belegt.`);
    seenVehicles.add(placement.vehicleId);
    seenSlots.add(placement.slotId);
    if (vehicle && slot) {
      if (slot.locationId !== placement.locationId)
        problems.push(`Stellplatz ${slot.id} gehört zu einem anderen Standort.`);
      if (slot.role !== vehicle.kind) {
        problems.push(
          `${vehicle.name} steht auf einem ${slot.role === 'locomotive' ? 'Lok' : 'Wagen'}stellplatz.`,
        );
      }
    }
    if (!Number.isInteger(placement.offsetMm) || placement.offsetMm < 0) {
      problems.push(`Ungültige Position ${placement.offsetMm} mm.`);
    }
  }
  for (const location of content.locations) {
    const here = placements
      .filter((placement) => placement.locationId === location.id)
      .sort((a, b) => a.offsetMm - b.offsetMm);
    if (here.length === 0) continue;
    const geometry = locationGeometry(content, system, location);
    if (geometry.status !== 'ok') {
      problems.push(geometry.message);
      continue;
    }
    let end = 0;
    for (const placement of here) {
      const length = byId.get(placement.vehicleId)?.lengthMm ?? 0;
      if (placement.offsetMm < end) problems.push(`Fahrzeuge überlappen in „${location.name}“.`);
      end = placement.offsetMm + length;
      if (end > geometry.usableMm) {
        problems.push(`„${location.name}“ ist überbelegt (${end} mm von ${geometry.usableMm} mm).`);
      }
    }
  }
  const traitIds = locomotives.map((locomotive) => locomotive.traitId);
  if (new Set(traitIds).size !== traitIds.length)
    problems.push('Eine Eigenschaft ist doppelt vergeben.');
  for (const locomotive of locomotives) {
    if (byId.get(locomotive.vehicleId)?.kind !== 'locomotive')
      problems.push('Eigenschaft an einem Nicht-Lok-Fahrzeug.');
    if (!placements.some((placement) => placement.vehicleId === locomotive.vehicleId)) {
      problems.push(
        `Lok ${byId.get(locomotive.vehicleId)?.name ?? locomotive.vehicleId} hat keinen Stellplatz.`,
      );
    }
  }
  return problems;
}
