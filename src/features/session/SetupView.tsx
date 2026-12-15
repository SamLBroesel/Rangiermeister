// Darstellung einer Aufstellung: Loks mit zugeloster Eigenschaft und der Gleisplan mit allen
// Positionen (wie beim Aufstellen), darunter aufklappbar als Liste.
import {
  traitText,
  type Placement,
  type SessionLocomotive,
  type SessionTrait,
  type SessionVehicle,
} from '../../domain/session/session';
import type { TrackSystem } from '../../domain/track/catalog';
import type { LayoutContent } from '../../domain/track/layout';
import { Badge } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';
import { PlacementPlan } from './setup/PlacementPlan';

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
        <span className="loco-trait__name">{locomotive.name}</span>
        {trait && <TraitBadge trait={trait} />}
        {trait && <span className="small">{traitText(trait)}</span>}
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
          Aufstellung
        </h2>
        {compactedLocationIds.length > 0 && (
          <p className="small muted">
            Lücken geschlossen:{' '}
            {content.locations
              .filter((location) => compactedLocationIds.includes(location.id))
              .map((location) => location.name)
              .join(', ')}
          </p>
        )}
        <PlacementPlan
          content={content}
          system={system}
          vehicles={vehicles}
          placements={placements}
          label="Aufstellung auf der Anlage"
        />
      </section>
    </div>
  );
}
