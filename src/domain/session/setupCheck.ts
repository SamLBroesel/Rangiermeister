// Unabhängige Prüfung einer Aufstellung (ohne Kenntnis des Generators): eindeutige Fahrzeuge und
// Standorte, keine Überlappung, keine Überlänge, Eigenschaften eindeutig.
import type { TrackSystem } from '../track/catalog';
import type { LayoutContent } from '../track/layout';
import { locationGeometry } from '../track/locationGeometry';
import { locationAllows } from '../track/locations';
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
  for (const placement of placements) {
    const vehicle = byId.get(placement.vehicleId);
    const location = content.locations.find((candidate) => candidate.id === placement.locationId);
    if (!vehicle) problems.push(`Unbekanntes Fahrzeug ${placement.vehicleId}.`);
    if (!location) problems.push(`Unbekannter Standort ${placement.locationId}.`);
    else if (location.closed)
      problems.push(`„${location.name}“ ist für diesen Betriebstag abgewählt und muss leer sein.`);
    if (seenVehicles.has(placement.vehicleId))
      problems.push(`Fahrzeug ${vehicle?.name ?? placement.vehicleId} steht doppelt.`);
    seenVehicles.add(placement.vehicleId);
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
  // Leere ID = Lok ohne Eigenschaft (beide Gruppen ausgeschaltet), darf mehrfach vorkommen.
  const traitIds = locomotives.map((locomotive) => locomotive.traitId).filter((id) => id !== '');
  if (new Set(traitIds).size !== traitIds.length)
    problems.push('Eine Eigenschaft ist doppelt vergeben.');
  for (const locomotive of locomotives) {
    if (byId.get(locomotive.vehicleId)?.kind !== 'locomotive')
      problems.push('Eigenschaft an einem Nicht-Lok-Fahrzeug.');
    if (!placements.some((placement) => placement.vehicleId === locomotive.vehicleId)) {
      problems.push(
        `Lok ${byId.get(locomotive.vehicleId)?.name ?? locomotive.vehicleId} hat keine Position.`,
      );
    }
  }
  return problems;
}

/**
 * Hinweise, keine Fehler: Von Hand darf jedes Fahrzeug überall stehen, auch eine Lok auf einem
 * Standort ohne „Loks erlaubt“ (Änderung „Aufstellen“, Frage 4).
 */
export function placementHints(
  content: LayoutContent,
  vehicles: readonly SessionVehicle[],
  placements: readonly Placement[],
): string[] {
  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  return placements.flatMap((placement) => {
    const vehicle = byId.get(placement.vehicleId);
    const location = content.locations.find((candidate) => candidate.id === placement.locationId);
    if (!vehicle || !location) return [];
    const allows = locationAllows(content, location);
    return (vehicle.kind === 'locomotive' ? allows.locomotives : allows.wagons)
      ? []
      : [
          `${vehicle.name} steht auf „${location.name}“, das sonst keine ${vehicle.kind === 'locomotive' ? 'Loks' : 'Wagen'} vorsieht.`,
        ];
  });
}
