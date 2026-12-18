// Betriebsbedingungen im Betriebstag: fällige Ereignisse vorschlagen, nach realer Umsetzung
// bestätigen oder überspringen; aktive Bedingungen anzeigen und beenden. Ein vorgeschlagenes
// Ereignis erscheint als Fenster (Betriebstag und Auftragsseite), bis es entschieden oder für
// später weggeklickt ist; danach bleibt es im Bereich „Betriebsbedingungen“.
import { useEffect, useState } from 'react';
import { loadEventFrequencies, loadTraitFrequencies } from '../../app/eventFrequencies';
import { useNightShiftTheme } from '../../app/theme';
import { notify, notifyError } from '../../app/toasts';
import { createId } from '../../domain/entity';
import {
  activeConditions,
  drawEvent,
  eventDescriptions,
  eventDue,
  eventLabels,
  needsRealChange,
  type SessionEvent,
} from '../../domain/session/events';
import type { OrderRecord } from '../../domain/session/orderRecord';
import type { Session } from '../../domain/session/session';
import { sessionVehicleOf } from '../../domain/session/snapshot';
import { createRng, newSeed } from '../../domain/random';
import { buildNetwork } from '../../domain/shunting/network';
import { createModel, stateFromPlacements } from '../../domain/shunting/state';
import { solve } from '../../solver/solver';
import { completedLocoIds } from '../orders/orderRequest';
import { findTrackSystem } from '../../library/trackSystems';
import { sessionTraits } from '../../library/traits';
import { gameRepository, repository } from '../../storage/instance';
import { ConcurrentEditError } from '../../storage/repository';
import type { TrackSystem } from '../../domain/track/catalog';
import { Button, Dialog, Notice, Panel } from '../../ui/components';

function completedOf(orders: readonly OrderRecord[]): number {
  return orders.filter((order) => order.status === 'completed').length;
}

async function propose(
  session: Session,
  orders: readonly OrderRecord[],
): Promise<SessionEvent | null> {
  const completed = completedOf(orders);
  const settings = session.settings.events;
  const system = findTrackSystem(session.trackSystemId);
  if (!settings || !system) return null;
  const fleet = (await repository.listVehicles()).flatMap((vehicle) => {
    const result = sessionVehicleOf(vehicle);
    return result.eligible ? [result.vehicle] : [];
  });
  const model = createModel(buildNetwork(session.layout, system), session.vehicles);
  const state = stateFromPlacements(model, session.placements);
  // Lokschuppenfahrt (Lokschaden, Inspektion): Kann die Lok allein dorthin fahren?
  const canReach = (vehicleId: string, locationId: string) =>
    solve(
      model,
      state,
      { conditions: [{ kind: 'vehicleIn', vehicleId, locationIds: [locationId] }] },
      [vehicleId],
      { maxNodes: 3000, timeMs: 300 },
    ).status === 'SOLVED';
  const event = drawEvent({
    session,
    model,
    fleet,
    traits: sessionTraits(),
    completed,
    frequencies: loadEventFrequencies(),
    traitFrequencies: loadTraitFrequencies(),
    system,
    lastLocoId: completedLocoIds(orders).at(-1) ?? null,
    canReach,
    rng: createRng(newSeed()),
    id: createId(),
    now: new Date().toISOString(),
  });
  if (event) await gameRepository.proposeEvent(session.id, session.revision, event);
  return event;
}

/** Schlägt ein fälliges Ereignis automatisch vor (nur ohne offenen Auftrag). */
export function useEventProposal(session: Session, orders: readonly OrderRecord[] | null) {
  const completed = orders ? completedOf(orders) : 0;
  const open = orders?.some((order) => order.status === 'selected') ?? true;
  const due =
    session.status === 'active' &&
    orders !== null &&
    !open &&
    eventDue(session.settings.events, session.events ?? [], completed, session.id);
  useEffect(() => {
    if (!due) return;
    propose(session, orders ?? []).catch((error: unknown) => {
      if (!(error instanceof ConcurrentEditError)) notifyError(error);
    });
    // Je Stand höchstens ein Versuch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, session.revision, completed]);
}

function confirmLabel(event: SessionEvent): string {
  return needsRealChange(event)
    ? 'Real umgesetzt – bestätigen'
    : event.change
      ? 'Übernehmen'
      : 'Bedingung annehmen';
}

function confirmEvent(session: Session, event: SessionEvent, system: TrackSystem) {
  return gameRepository.confirmEvent(session.id, session.revision, event.id, system);
}

function skipEvent(session: Session, event: SessionEvent) {
  return gameRepository.skipEvent(session.id, session.revision, event.id);
}

/**
 * Fenster für ein vorgeschlagenes Ereignis: Art, kurze Erklärung, konkrete Wirkung und die
 * Entscheidung. „Später“ schließt nur das Fenster; das Ereignis bleibt offen.
 */
export function EventDialog({
  session,
  orders,
}: {
  session: Session;
  orders: readonly OrderRecord[];
}) {
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const proposed = (session.events ?? []).find((event) => event.status === 'proposed');
  const open = orders.some((order) => order.status === 'selected');
  if (!proposed || open || dismissed === proposed.id || session.status !== 'active') return null;
  const system = findTrackSystem(session.trackSystemId);
  const description =
    proposed.kind in eventDescriptions
      ? eventDescriptions[proposed.kind as keyof typeof eventDescriptions]
      : null;
  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await action();
      notify(message);
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      title={`Ereignis: ${eventLabels[proposed.kind]}`}
      onClose={() => setDismissed(proposed.id)}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={() => setDismissed(proposed.id)}>
            Später
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => void run(() => skipEvent(session, proposed), 'Ereignis übersprungen.')}
          >
            Überspringen
          </Button>
          <Button
            variant="primary"
            icon="check"
            disabled={busy || !system}
            onClick={() =>
              system &&
              void run(
                () => confirmEvent(session, proposed, system),
                `„${eventLabels[proposed.kind]}“ bestätigt.`,
              )
            }
          >
            {confirmLabel(proposed)}
          </Button>
        </>
      }
    >
      <div className="event-dialog">
        <span className="event-dialog__stamp" aria-hidden="true">
          {eventLabels[proposed.kind]}
        </span>
        {description && <p className="muted">{description}</p>}
        <p className="event-dialog__text">{proposed.text}</p>
        <p className="small muted">
          {needsRealChange(proposed)
            ? 'Erst real an der Anlage umsetzen, dann bestätigen. Bisherige Angebote werden danach neu berechnet.'
            : 'Die Bedingung gilt nach dem Annehmen; „Überspringen“ verwirft das Ereignis. Mit „Später“ bleibt es im Bereich „Betriebsbedingungen“ auf der Betriebstagsseite offen.'}
        </p>
      </div>
    </Dialog>
  );
}

/** Hinweis auf vorgeschlagenes Ereignis und aktive Bedingungen (Auftragsseiten). */
export function EventNotices({
  session,
  orders,
}: {
  session: Session;
  orders: readonly OrderRecord[];
}) {
  const events = session.events ?? [];
  const proposed = events.find((event) => event.status === 'proposed');
  const active = activeConditions(events, completedOf(orders));
  useNightShiftTheme(
    session.status === 'active' && active.some((event) => event.kind === 'nightShift'),
  );
  return (
    <>
      {proposed && (
        <Notice tone="warning" title={`Ereignis: ${eventLabels[proposed.kind]}`}>
          {proposed.text} Vor der Auftragswahl auf der Betriebstagsseite bestätigen oder
          überspringen.
        </Notice>
      )}
      {active.map((event) => (
        <Notice key={event.id} title={eventLabels[event.kind]}>
          {event.text}
        </Notice>
      ))}
    </>
  );
}

export function EventsPanel({
  session,
  orders,
}: {
  session: Session;
  orders: readonly OrderRecord[];
}) {
  const [busy, setBusy] = useState(false);
  const settings = session.settings.events;
  const events = session.events ?? [];
  const completed = completedOf(orders);
  const proposed = events.find((event) => event.status === 'proposed');
  const active = activeConditions(events, completed);
  useNightShiftTheme(
    session.status === 'active' && active.some((event) => event.kind === 'nightShift'),
  );
  if (!settings?.enabled) return null;
  const open = orders.some((order) => order.status === 'selected');
  const system = findTrackSystem(session.trackSystemId);

  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await action();
      notify(message);
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Betriebsbedingungen">
      <EventDialog session={session} orders={orders} />
      <p className="small muted">
        Ereignisse wirken erst nach Bestätigung. Während eines offenen Auftrags gibt es keine
        Ereignisse.
      </p>
      {proposed && (
        <div className="event-card">
          <strong>{eventLabels[proposed.kind]}</strong>
          <p>{proposed.text}</p>
          <div className="button-row">
            <Button
              variant="primary"
              icon="check"
              disabled={busy || open || !system}
              onClick={() =>
                system &&
                void run(
                  () => confirmEvent(session, proposed, system),
                  `„${eventLabels[proposed.kind]}“ bestätigt.`,
                )
              }
            >
              {confirmLabel(proposed)}
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => void run(() => skipEvent(session, proposed), 'Ereignis übersprungen.')}
            >
              Überspringen
            </Button>
          </div>
        </div>
      )}
      {active.length > 0 && (
        <ul className="variant-list">
          {active.map((event) => (
            <li key={event.id} className="variant-list__item">
              <span>
                <strong>{eventLabels[event.kind]}</strong> {event.text}
                {event.untilCompleted !== undefined &&
                  ` (bis ${event.untilCompleted - completed} weitere Aufträge erledigt sind)`}
              </span>
              <Button
                size="small"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => gameRepository.endEvent(session.id, session.revision, event.id),
                    'Bedingung beendet.',
                  )
                }
              >
                Beenden
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!proposed && active.length === 0 && (
        <p className="small">Derzeit gilt keine besondere Betriebsbedingung.</p>
      )}
      {!proposed && (
        <Button
          disabled={busy || open}
          onClick={() =>
            void run(async () => {
              const event = await propose(session, orders);
              if (!event) throw new Error('Kein Ereignis ist derzeit anwendbar.');
            }, 'Ereignis gezogen.')
          }
        >
          Ereignis ziehen
        </Button>
      )}
    </Panel>
  );
}
