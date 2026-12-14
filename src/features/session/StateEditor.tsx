// Istzustand erfassen: je Standort die Fahrzeugfolge ab der Zufahrt. Fahrzeuge lassen sich
// verschieben und umsetzen; die App prüft Vollständigkeit, Belegung und optional das
// Auftragsziel. Gespeichert wird erst nach ausdrücklicher Bestätigung.
import { useMemo, useState } from 'react';
import {
  checkCapturedState,
  placementsFromSequences,
  sequencesFromPlacements,
  unmetGoal,
} from '../../domain/session/gameState';
import type { Placement, Session } from '../../domain/session/session';
import type { Goal } from '../../domain/shunting/goal';
import { buildNetwork } from '../../domain/shunting/network';
import { createModel, stateFromPlacements } from '../../domain/shunting/state';
import type { TrackSystem } from '../../domain/track/catalog';
import { Button, Notice, Panel } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';
import { vehicleLabel } from '../orders/orderRequest';
import { openLocations } from '../../domain/track/locations';

export interface StateEditorProps {
  session: Session;
  system: TrackSystem;
  initial: readonly Placement[];
  title: string;
  intro: string;
  confirmLabel: string;
  /** Muss erfüllt sein, damit bestätigt werden kann (Auftragsabschluss). */
  goal?: Goal;
  busy?: boolean;
  onConfirm: (placements: Placement[]) => void;
  onCancel: () => void;
}

export function StateEditor({
  session,
  system,
  initial,
  title,
  intro,
  confirmLabel,
  goal,
  busy = false,
  onConfirm,
  onCancel,
}: StateEditorProps) {
  const layout = session.layout;
  const vehicles = session.vehicles;
  const model = useMemo(
    () => createModel(buildNetwork(layout, system), vehicles),
    [layout, system, vehicles],
  );
  const [sequences, setSequences] = useState(() => sequencesFromPlacements(layout, initial));
  const label = (id: string) => vehicleLabel(session, id);
  const placements = placementsFromSequences(model, sequences);
  const problems = checkCapturedState(layout, model, placements, label);
  const unmet =
    goal && problems.length === 0
      ? unmetGoal(layout, model, stateFromPlacements(model, placements), goal, label)
      : [];
  const changed =
    JSON.stringify([...sequences]) !==
    JSON.stringify([...sequencesFromPlacements(layout, initial)]);

  const update = (change: (next: Map<string, string[]>) => void) =>
    setSequences((old) => {
      const next = new Map([...old].map(([id, list]) => [id, [...list]]));
      change(next);
      return next;
    });
  const shift = (locationId: string, index: number, delta: number) =>
    update((next) => {
      const list = next.get(locationId);
      const other = index + delta;
      if (!list || other < 0 || other >= list.length) return;
      const a = list[index];
      const b = list[other];
      if (a === undefined || b === undefined) return;
      list[index] = b;
      list[other] = a;
    });
  const relocate = (vehicleId: string, from: string, to: string) =>
    update((next) => {
      next.set(
        from,
        (next.get(from) ?? []).filter((id) => id !== vehicleId),
      );
      next.set(to, [...(next.get(to) ?? []), vehicleId]);
    });

  return (
    <Panel title={title}>
      <p>{intro}</p>
      <div className="state-editor">
        {openLocations(layout).map((location) => {
          const list = sequences.get(location.id) ?? [];
          const info = model.network.locations.get(location.id);
          const segment = info
            ? model.network.segments[model.network.segmentIndex.get(info.segmentId) ?? -1]
            : undefined;
          const used = list.reduce((sum, id) => sum + (model.vehicles.get(id)?.lengthMm ?? 0), 0);
          const over = segment ? used > segment.capacityMm : false;
          return (
            <section
              key={location.id}
              className={`state-editor__location${over ? ' is-over' : ''}`}
              aria-label={`Standort ${location.name}`}
            >
              <header className="state-editor__header">
                <strong>{location.name}</strong>
                <span className="small muted">
                  {used} von {segment?.capacityMm ?? '?'} mm · ab Zufahrt
                </span>
              </header>
              {list.length === 0 ? (
                <p className="small muted">leer</p>
              ) : (
                <ol className="state-editor__list">
                  {list.map((vehicleId, index) => {
                    const vehicle = vehicles.find((entry) => entry.id === vehicleId);
                    const name = label(vehicleId);
                    return (
                      <li key={vehicleId} className="state-editor__item">
                        <span className="state-editor__position">{index + 1}</span>
                        <VehicleImage
                          image={vehicle?.image ?? null}
                          alt=""
                          className="state-editor__image"
                        />
                        <span className="state-editor__name">{name}</span>
                        <span className="state-editor__controls">
                          <Button
                            size="small"
                            variant="ghost"
                            disabled={index === 0}
                            ariaLabel={`${name} zur Zufahrt hin`}
                            onClick={() => shift(location.id, index, -1)}
                          >
                            ↑
                          </Button>
                          <Button
                            size="small"
                            variant="ghost"
                            disabled={index === list.length - 1}
                            ariaLabel={`${name} von der Zufahrt weg`}
                            onClick={() => shift(location.id, index, 1)}
                          >
                            ↓
                          </Button>
                          <select
                            className="state-editor__select"
                            aria-label={`Standort von ${name}`}
                            value={location.id}
                            onChange={(event) =>
                              relocate(vehicleId, location.id, event.target.value)
                            }
                          >
                            {openLocations(layout).map((target) => (
                              <option key={target.id} value={target.id}>
                                {target.name}
                              </option>
                            ))}
                          </select>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          );
        })}
      </div>
      <p className="small muted">
        Position 1 steht der Zufahrt am nächsten. Ein umgesetztes Fahrzeug kommt ans zufahrtferne
        Ende; mit den Pfeilen lässt sich die Reihenfolge anpassen.
      </p>
      {problems.length > 0 && (
        <Notice tone="warning" title="Zustand so nicht möglich">
          {problems.join(' ')}
        </Notice>
      )}
      {goal && problems.length === 0 && (
        <Notice
          tone={unmet.length === 0 ? 'success' : 'warning'}
          title={unmet.length === 0 ? 'Auftragsziel erfüllt' : 'Auftragsziel noch nicht erfüllt'}
        >
          {unmet.length === 0 ? 'Der erfasste Zustand erfüllt den Auftrag.' : unmet.join(' ')}
        </Notice>
      )}
      <div className="button-row">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          Abbrechen
        </Button>
        {changed && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => setSequences(sequencesFromPlacements(layout, initial))}
          >
            Zurücksetzen
          </Button>
        )}
        <Button
          variant="primary"
          icon="check"
          disabled={busy || problems.length > 0 || unmet.length > 0}
          onClick={() => onConfirm(placements)}
        >
          {confirmLabel}
        </Button>
      </div>
    </Panel>
  );
}
