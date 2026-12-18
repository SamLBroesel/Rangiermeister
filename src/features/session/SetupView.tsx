// Darstellung einer Aufstellung: Loks mit zugeloster Eigenschaft und der Gleisplan mit allen
// Positionen (wie beim Aufstellen), darunter aufklappbar als Liste.
import {
  type Placement,
  type SessionLocomotive,
  type SessionTrait,
  type SessionVehicle,
} from '../../domain/session/session';
import type { TrackSystem } from '../../domain/track/catalog';
import type { LayoutContent } from '../../domain/track/layout';
import { Badge } from '../../ui/components';
import { LocoCard } from '../orders/OrderCard';
import type { LocoStamp } from '../orders/orderRequest';
import { PlacementPlan } from './setup/PlacementPlan';

export function TraitBadge({ trait }: { trait: SessionTrait }) {
  const positive = trait.type === 'Positiv';
  return (
    <Badge kind={positive ? 'positive' : 'negative'} icon={positive ? 'positive' : 'negative'}>
      {trait.name} <span className="visually-hidden">({trait.type})</span>
    </Badge>
  );
}

export function LocoSection({
  vehicles,
  traits,
  locomotives,
  stamps,
}: {
  vehicles: readonly SessionVehicle[];
  traits: readonly SessionTrait[];
  locomotives: readonly SessionLocomotive[];
  /** Stempel je Lok (laufender Betriebstag). */
  stamps?: ReadonlyMap<string, LocoStamp>;
}) {
  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  return (
    <section aria-labelledby="setup-locos">
      <h2 id="setup-locos" className="section-title">
        Loks und Eigenschaften
      </h2>
      <div className="loco-grid">
        {locomotives.map((entry) => {
          const locomotive = byId.get(entry.vehicleId);
          return locomotive ? (
            <div key={entry.vehicleId} className="loco-slot">
              <LocoCard
                vehicle={locomotive}
                trait={traits.find((trait) => trait.id === entry.traitId)}
                name={locomotive.name}
                {...stamps?.get(entry.vehicleId)}
              />
            </div>
          ) : null;
        })}
      </div>
    </section>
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
  return (
    <div className="stack">
      <LocoSection vehicles={vehicles} traits={traits} locomotives={locomotives} />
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
