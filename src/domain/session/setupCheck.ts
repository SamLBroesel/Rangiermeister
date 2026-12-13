// Unabhängige Prüfung einer Aufstellung (ohne Kenntnis des Generators): eindeutige Fahrzeuge und
// Standorte, erlaubte Fahrzeugarten, keine Überlappung, keine Überlänge, Eigenschaften eindeutig.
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
    if (seenVehicles.has(placement.vehicleId))
      problems.push(`Fahrzeug ${vehicle?.name ?? placement.vehicleId} steht doppelt.`);
    seenVehicles.add(placement.vehicleId);
    if (vehicle && location) {
      const allows = locationAllows(content, location);
      if (vehicle.kind === 'locomotive' ? !allows.locomotives : !allows.wagons) {
        problems.push(
          `${vehicle.name} steht auf „${location.name}“, das ${vehicle.kind === 'locomotive' ? 'Loks' : 'Wagen'} nicht erlaubt.`,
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
        `Lok ${byId.get(locomotive.vehicleId)?.name ?? locomotive.vehicleId} hat keine Position.`,
      );
    }
  }
  return problems;
}
