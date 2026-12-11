// Übersicht: wie die App die Eigenschaften der Loks dieses Betriebstags digital umsetzt. Alle
// Regeln sind Entwurf (docs/Lokeigenschaften.md); fehlende Voraussetzungen werden genannt.
import type { Session } from '../../domain/session/session';
import { buildNetwork } from '../../domain/shunting/network';
import { traitEnvironment, traitRule } from '../../domain/traits/traitRules';
import type { TrackSystem } from '../../domain/track/catalog';
import { Panel, Tag } from '../../ui/components';
import { TraitBadge } from './SetupView';

export function TraitRulesPanel({ session, system }: { session: Session; system: TrackSystem }) {
  const env = traitEnvironment(buildNetwork(session.layout, system), session.layout.locations);
  return (
    <Panel title="Lokeigenschaften im Spiel">
      <ul className="trait-rules">
        {session.setup.locomotives.map((entry) => {
          const trait = session.traits.find((t) => t.id === entry.traitId);
          const rule = entry.traitId ? traitRule(entry.traitId) : undefined;
          const vehicle = session.vehicles.find((v) => v.id === entry.vehicleId);
          if (!trait) return null;
          const missing = rule?.notApplicable?.(env) ?? null;
          return (
            <li key={entry.vehicleId} className="trait-rules__item">
              <strong>{vehicle?.name ?? entry.vehicleId}</strong> <TraitBadge trait={trait} />{' '}
              {missing ? <Tag>Nicht anwendbar</Tag> : <Tag>Regel-Entwurf</Tag>}
              <span className="small">{missing ?? rule?.digital ?? 'Keine digitale Regel.'}</span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
