// Istzustand erfassen: Gleisplan wie beim Aufstellen; Fahrzeuge werden per Ziehen und Ablegen
// (oder Antippen, dann Ziel) auf andere Positionen gesetzt, belegte Ziele tauschen. Die App prüft
// Vollständigkeit, Belegung und optional das Auftragsziel. Gespeichert wird erst nach
// ausdrücklicher Bestätigung.
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { checkCapturedState, unmetGoal } from '../../domain/session/gameState';
import type { Placement, Session } from '../../domain/session/session';
import { moveSlot, placementsFromGrid } from '../../domain/setup/positions';
import type { Goal } from '../../domain/shunting/goal';
import { buildNetwork } from '../../domain/shunting/network';
import { createModel, stateFromPlacements } from '../../domain/shunting/state';
import type { TrackSystem } from '../../domain/track/catalog';
import { Button, Notice, Panel } from '../../ui/components';
import { vehicleLabel } from '../orders/orderRequest';
import { sessionGrid } from './setup/PlacementPlan';
import { SetupPlan, SetupSlotList } from './setup/SetupPlan';

export interface StateEditorProps {
  session: Session;
  system: TrackSystem;
  initial: readonly Placement[];
  title: string;
  intro: string;
  confirmLabel: string;
  /** Muss erfüllt sein, damit bestätigt werden kann (Auftragsabschluss). */
  goal?: Goal;
  /** Rangierpositionen anbieten (nur Zwischenstand eines offenen Auftrags). */
  allowShunting?: boolean;
  busy?: boolean;
  /** Dauerhaft sichtbar: Speichern und Abbrechen erscheinen erst nach einer Änderung. */
  inline?: boolean;
  onConfirm: (placements: Placement[]) => void;
  onCancel?: () => void;
  /** Erhält die gerade erfasste (auch ungespeicherte) Aufstellung, etwa für eine Prüfung außerhalb. */
  placementsRef?: RefObject<Placement[] | null>;
}

export function StateEditor({
  session,
  system,
  initial,
  title,
  intro,
  confirmLabel,
  goal,
  allowShunting = false,
  busy = false,
  inline = false,
  onConfirm,
  onCancel,
  placementsRef,
}: StateEditorProps) {
  const layout = session.layout;
  const vehicles = session.vehicles;
  const model = useMemo(
    () => createModel(buildNetwork(layout, system), vehicles),
    [layout, system, vehicles],
  );
  const start = useMemo(
    () => sessionGrid(layout, system, vehicles, initial, allowShunting),
    [layout, system, vehicles, initial, allowShunting],
  );
  const [grid, setGrid] = useState(start.grid);
  const byId = useMemo(() => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])), [vehicles]);
  const label = (id: string) => vehicleLabel(session, id);
  const placements = placementsFromGrid(grid, vehicles, start.maxLengthMm);
  useEffect(() => {
    if (placementsRef) placementsRef.current = placements;
  });
  const problems = checkCapturedState(layout, model, placements, label, allowShunting);
  const unmet =
    goal && problems.length === 0
      ? unmetGoal(layout, model, stateFromPlacements(model, placements), goal, label)
      : [];
  const changed =
    JSON.stringify(grid.map((location) => location.slots)) !==
    JSON.stringify(start.grid.map((location) => location.slots));

  return (
    <Panel title={title}>
      <p>{intro}</p>
      <SetupPlan
        content={start.content}
        system={system}
        grid={grid}
        maxLengthMm={start.maxLengthMm}
        vehicles={byId}
        label={`${title}: Aufstellplan`}
        onMove={(from, to) => setGrid((old) => moveSlot(old, from, to))}
      />
      <details className="setup-slots__details">
        <summary>Positionen als Liste</summary>
        <SetupSlotList grid={grid} vehicles={byId} />
      </details>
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
      {(!inline || changed) && (
        <div className="button-row">
          {inline ? (
            <Button variant="ghost" disabled={busy} onClick={() => setGrid(start.grid)}>
              Abbrechen
            </Button>
          ) : (
            <>
              {onCancel && (
                <Button variant="ghost" disabled={busy} onClick={onCancel}>
                  Abbrechen
                </Button>
              )}
              {changed && (
                <Button variant="ghost" disabled={busy} onClick={() => setGrid(start.grid)}>
                  Zurücksetzen
                </Button>
              )}
            </>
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
      )}
    </Panel>
  );
}
