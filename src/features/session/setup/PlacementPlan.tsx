// Aufstellung einer Sitzung als Gleisplan (wie beim Aufstellen) plus Positionsliste.
import { useMemo } from 'react';
import type { Placement, SessionVehicle } from '../../../domain/session/session';
import {
  gridFromPlacements,
  maxVehicleLength,
  type SetupGrid,
} from '../../../domain/setup/positions';
import type { TrackSystem } from '../../../domain/track/catalog';
import type { LayoutContent } from '../../../domain/track/layout';
import { openLocations } from '../../../domain/track/locations';
import { SetupPlan, SetupSlotList } from './SetupPlan';

/** Raster der offenen Standorte (abgewählte sind für den Betriebstag nicht vorhanden). */
export function sessionGrid(
  content: LayoutContent,
  system: TrackSystem,
  vehicles: readonly SessionVehicle[],
  placements: readonly Placement[],
): { grid: SetupGrid; dropped: Placement[]; maxLengthMm: number } {
  const maxLengthMm = maxVehicleLength(vehicles);
  const open = new Set(openLocations(content).map((location) => location.id));
  const { grid, dropped } = gridFromPlacements(content, system, placements, maxLengthMm);
  return {
    grid: grid.filter((location) => open.has(location.locationId)),
    dropped,
    maxLengthMm,
  };
}

/** Nur Anzeige: Gleisplan mit belegten Positionen, darunter aufklappbar als Liste. */
export function PlacementPlan({
  content,
  system,
  vehicles,
  placements,
  label,
}: {
  content: LayoutContent;
  system: TrackSystem;
  vehicles: readonly SessionVehicle[];
  placements: readonly Placement[];
  label?: string;
}) {
  const { grid, maxLengthMm } = useMemo(
    () => sessionGrid(content, system, vehicles, placements),
    [content, system, vehicles, placements],
  );
  const byId = useMemo(() => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])), [vehicles]);
  return (
    <>
      <SetupPlan
        content={content}
        system={system}
        grid={grid}
        maxLengthMm={maxLengthMm}
        vehicles={byId}
        {...(label ? { label } : {})}
      />
      <details className="setup-slots__details">
        <summary>Positionen als Liste</summary>
        <SetupSlotList grid={grid} vehicles={byId} />
      </details>
    </>
  );
}
