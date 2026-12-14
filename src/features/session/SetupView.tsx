// Darstellung einer Aufstellung: je Standort die Fahrzeuge ab der Zufahrt (Position 1 = vorderster,
// der Zufahrt nächster), mit Position in mm; Loks mit zugeloster Eigenschaft.
import type {
  Placement,
  SessionLocomotive,
  SessionTrait,
  SessionVehicle,
} from '../../domain/session/session';
import type { TrackSystem } from '../../domain/track/catalog';
import type { LayoutContent } from '../../domain/track/layout';
import { farEndLabels, locationGeometry } from '../../domain/track/locationGeometry';
import { placementsByLocation } from '../../generator/setup';
import { locationImageUrl } from '../../ui/assets';
import { Badge } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';
import { openLocations } from '../../domain/track/locations';

export function TraitBadge({ trait }: { trait: SessionTrait }) {
  const positive = trait.type === 'Positiv';
  return (
    <Badge kind={positive ? 'positive' : 'negative'} icon={positive ? 'positive' : 'negative'}>
      {trait.name} <span className="visually-hidden">({trait.type})</span>
    </Badge>
  );
}

export function LocomotiveWithTrait({
  locomotive,
  trait,
}: {
  locomotive: SessionVehicle;
  trait: SessionTrait | undefined;
}) {
  return (
    <div className="loco-trait">
      <VehicleImage image={locomotive.image} alt={locomotive.name} className="loco-trait__image" />
      <span className="loco-trait__body">
        <span className="loco-trait__name">
          {locomotive.name} <span className="muted small">{locomotive.number}</span>
        </span>
        {trait && <TraitBadge trait={trait} />}
        {trait && <span className="small">{trait.originalText}</span>}
        <span className="loco-trait__meta small muted">{locomotive.lengthMm} mm</span>
      </span>
    </div>
  );
}

export interface SetupViewProps {
  content: LayoutContent;
  system: TrackSystem;
  vehicles: readonly SessionVehicle[];
  traits: readonly SessionTrait[];
  placements: readonly Placement[];
  locomotives: readonly SessionLocomotive[];
  compactedLocationIds?: readonly string[];
}

export function SetupView({
  content,
  system,
  vehicles,
  traits,
  placements,
  locomotives,
  compactedLocationIds = [],
}: SetupViewProps) {
  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const grouped = placementsByLocation(placements);
  return (
    <div className="stack">
      <section aria-labelledby="setup-locos">
        <h2 id="setup-locos" className="section-title">
          Loks und Eigenschaften
        </h2>
        <div className="loco-row">
          {locomotives.map((entry) => {
            const locomotive = byId.get(entry.vehicleId);
            return locomotive ? (
              <LocomotiveWithTrait
                key={entry.vehicleId}
                locomotive={locomotive}
                trait={traits.find((trait) => trait.id === entry.traitId)}
              />
            ) : null;
          })}
        </div>
      </section>
      <section aria-labelledby="setup-tracks">
        <h2 id="setup-tracks" className="section-title">
          Aufstellung je Standort
        </h2>
        <div className="track-list">
          {openLocations(content).map((location) => {
            const here = grouped.get(location.id) ?? [];
            const geometry = locationGeometry(content, system, location);
            const used = here.reduce(
              (sum, placement) => sum + (byId.get(placement.vehicleId)?.lengthMm ?? 0),
              0,
            );
            return (
              <figure key={location.id} className="track-strip">
                <figcaption className="track-strip__caption">
                  {location.imageKey && (
                    <img
                      className="track-strip__location"
                      src={locationImageUrl(location.imageKey)}
                      alt=""
                    />
                  )}
                  <span className="track-strip__name">{location.name}</span>
                  {geometry.status === 'ok' && (
                    <span className="track-strip__count">
                      {used} / {geometry.usableMm} mm · {farEndLabels[geometry.farEnd]}
                    </span>
                  )}
                  {compactedLocationIds.includes(location.id) && (
                    <Badge kind="order">Lücken geschlossen</Badge>
                  )}
                </figcaption>
                <ol
                  className="track-strip__slots"
                  aria-label={`Belegung ${location.name}, vorn an der Zufahrt`}
                >
                  <li className="track-strip__access" aria-hidden="true">
                    Zufahrt
                  </li>
                  {here.length === 0 && (
                    <li className="track-strip__slot track-strip__slot--free">
                      <span className="track-strip__label">leer</span>
                    </li>
                  )}
                  {here.map((placement, index) => {
                    const vehicle = byId.get(placement.vehicleId);
                    return (
                      <li key={placement.vehicleId} className="track-strip__slot">
                        {vehicle && <VehicleImage image={vehicle.image} alt="" />}
                        <span className="track-strip__label">
                          <span className="track-strip__pos">{index + 1}</span>
                          {vehicle
                            ? `${vehicle.name} ${vehicle.number}`.trim()
                            : placement.vehicleId}
                        </span>
                        <span className="small muted">
                          ab {placement.offsetMm} mm{vehicle?.kind === 'locomotive' ? ' · Lok' : ''}
                        </span>
                      </li>
                    );
                  })}
                  {geometry.status === 'ok' && geometry.farEnd === 'buffer' && (
                    <li className="track-strip__buffer" aria-hidden="true" />
                  )}
                </ol>
              </figure>
            );
          })}
        </div>
      </section>
    </div>
  );
}
