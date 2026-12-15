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
import { buildNetwork } from '../../../domain/shunting/network';
import { shuntingLocations } from '../../../domain/shunting/shuntingPositions';
import { createModel } from '../../../domain/shunting/state';
import { SetupPlan, SetupSlotList } from './SetupPlan';

/**
 * Raster der offenen Standorte (abgewählte sind für den Betriebstag nicht vorhanden). Belegte
 * Rangierpositionen erscheinen immer, freie nur mit allShunting (Zwischenstand erfassen).
 */
export function sessionGrid(
  content: LayoutContent,
  system: TrackSystem,
  vehicles: readonly SessionVehicle[],
  placements: readonly Placement[],
  allShunting = false,
): { grid: SetupGrid; dropped: Placement[]; maxLengthMm: number; content: LayoutContent } {
  const maxLengthMm = maxVehicleLength(vehicles);
  const model = createModel(buildNetwork(content, system), vehicles);
  const shunting = shuntingLocations(model).filter(
    (location) =>
      allShunting || placements.some((placement) => placement.locationId === location.id),
  );
  const withShunting = { ...content, locations: [...content.locations, ...shunting] };
  const open = new Set(openLocations(withShunting).map((location) => location.id));
  const { grid, dropped } = gridFromPlacements(withShunting, system, placements, maxLengthMm);
  return {
    grid: grid.filter((location) => open.has(location.locationId)),
    dropped,
    maxLengthMm,
    // Anlage samt angezeigten Rangierpositionen (für den Gleisplan).
    content: withShunting,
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
  const {
    grid,
    maxLengthMm,
    content: planContent,
  } = useMemo(
    () => sessionGrid(content, system, vehicles, placements),
    [content, system, vehicles, placements],
  );
  const byId = useMemo(() => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])), [vehicles]);
  return (
    <>
      <SetupPlan
        content={planContent}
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
