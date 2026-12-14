// Neuer Betriebstag (Änderung „Aufstellen“): erst die Anlage wählen (mit aktuell aufgestellten
// Loks und Wagen), dann der Aufstellungsbildschirm mit dem bekannten Zustand der Anlage.
import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { hrefFor } from '../../app/router';
import type { Vehicle } from '../../domain/fleet/vehicle';
import { sessionVehicleOf } from '../../domain/session/snapshot';
import type { LayoutState } from '../../domain/setup/layoutState';
import type { Layout } from '../../domain/track/layout';
import { validateLayout } from '../../domain/track/validation';
import { plural } from '../../domain/text';
import { sessionTraits } from '../../library/traits';
import { findTrackSystem } from '../../library/trackSystems';
import {
  layoutStateRepository,
  repository,
  sessionRepository,
  useLiveQuery,
} from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, EmptyState, Notice } from '../../ui/components';
import { SetupScreen } from './setup/SetupScreen';

const traits = sessionTraits();

function layoutReadiness(layout: Layout): { ok: boolean; reason: string } {
  const system = findTrackSystem(layout.trackSystemId);
  if (!system) return { ok: false, reason: 'Gleissystem fehlt' };
  if (layout.status !== 'released')
    return { ok: false, reason: 'Entwurf – erst im Editor freigeben' };
  if (!validateLayout(layout, system).canRelease)
    return { ok: false, reason: 'Prüfung meldet Fehler' };
  return { ok: true, reason: '' };
}

export function SessionNewPage() {
  const data = useLiveQuery(async () => {
    const [layouts, vehicles, current, states] = await Promise.all([
      repository.listLayouts(),
      repository.listVehicles(),
      sessionRepository.currentSession(),
      layoutStateRepository.listStates(),
    ]);
    return { layouts, vehicles, current, states };
  }, 'session-new');
  const [layoutId, setLayoutId] = useState<string | null>(null);

  if (data.status === 'loading') return <p className="muted">Lädt …</p>;
  if (data.status === 'error') return <p role="alert">Daten konnten nicht geladen werden.</p>;
  const { layouts, vehicles, current, states } = data.value;
  if (current?.status === 'active') {
    return (
      <EmptyState
        title="Es läuft bereits ein Betriebstag"
        action={
          <Button variant="primary" onClick={() => navigate({ name: 'session' })}>
            Zum laufenden Betriebstag
          </Button>
        }
      >
        Ein neuer Betriebstag kann erst beginnen, wenn der laufende beendet ist. Den Zustand der
        Anlage korrigierst du im laufenden Betriebstag.
      </EmptyState>
    );
  }
  const layout = layouts.find((candidate) => candidate.id === layoutId);
  const system = layout ? findTrackSystem(layout.trackSystemId) : undefined;
  if (layout && system && layoutReadiness(layout).ok) {
    const eligible = vehicles.flatMap((vehicle) => {
      const result = sessionVehicleOf(vehicle);
      return result.eligible ? [result.vehicle] : [];
    });
    return (
      <>
        <PageHeader kicker="Spielvorbereitung" title={`Aufstellung: ${layout.name}`} />
        <SetupScreen
          key={layout.id}
          layout={layout}
          system={system}
          vehicles={eligible}
          fleet={vehicles}
          traits={traits}
          state={states.find((state) => state.layoutId === layout.id)}
          hasDraft={current?.status === 'setup'}
          onBack={() => setLayoutId(null)}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader kicker="Spielvorbereitung" title="Neuer Betriebstag" />
      {current?.status === 'setup' && (
        <Notice tone="warning">
          Ein noch nicht bestätigter Betriebstag wird beim Starten eines neuen ersetzt.
        </Notice>
      )}
      <LayoutChooser layouts={layouts} vehicles={vehicles} states={states} onSelect={setLayoutId} />
    </>
  );
}

function stateCounts(state: LayoutState | undefined, vehicles: readonly Vehicle[]) {
  const kinds = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.kind]));
  const placements = state?.placements ?? [];
  return {
    locomotives: placements.filter((p) => kinds.get(p.vehicleId) === 'locomotive').length,
    wagons: placements.filter((p) => kinds.get(p.vehicleId) === 'wagon').length,
  };
}

function LayoutChooser({
  layouts,
  vehicles,
  states,
  onSelect,
}: {
  layouts: Layout[];
  vehicles: Vehicle[];
  states: LayoutState[];
  onSelect: (id: string) => void;
}) {
  if (layouts.length === 0) {
    return (
      <EmptyState
        title="Noch keine eigene Anlage"
        action={
          <a className="btn btn--primary btn--normal" href={hrefFor({ name: 'layouts' })}>
            Zu den Anlagen
          </a>
        }
      >
        Lege eine Anlage an oder kopiere eine Beispielanlage, lege Standorte fest (Loks und/oder
        Wagen erlaubt) und gib sie frei.
      </EmptyState>
    );
  }
  return (
    <>
      <p>Welche Anlage bespielst du?</p>
      <div className="choice-grid">
        {layouts.map((layout) => {
          const readiness = layoutReadiness(layout);
          const counts = stateCounts(
            states.find((state) => state.layoutId === layout.id),
            vehicles,
          );
          const empty = counts.locomotives + counts.wagons === 0;
          return (
            <button
              key={layout.id}
              type="button"
              className={`choice-card${readiness.ok ? '' : ' choice-card--disabled'}`}
              disabled={!readiness.ok}
              onClick={() => onSelect(layout.id)}
            >
              <span className="choice-card__title">{layout.name}</span>
              <span className="choice-card__text">
                {empty
                  ? 'Noch nichts aufgestellt'
                  : `Aufgestellt: ${plural(counts.locomotives, 'Lok', 'Loks')}, ${plural(counts.wagons, 'Wagen', 'Wagen')}`}
                {` · ${plural(layout.locations.length, 'Standort', 'Standorte')}`}
              </span>
              <span className="choice-card__badges">
                {readiness.ok ? (
                  <Badge kind="positive" icon="check">
                    Freigegeben
                  </Badge>
                ) : (
                  <Badge kind="neutral">{readiness.reason}</Badge>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
