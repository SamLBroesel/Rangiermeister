import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import type { Session } from '../../domain/session/session';
import { plural } from '../../domain/text';
import { findTrackSystem } from '../../library/trackSystems';
import {
  gameRepository,
  orderRepository,
  sessionRepository,
  useLiveQuery,
} from '../../storage/instance';
import { useNow } from '../../ui/useNow';
import {
  currentPlayer,
  endConditionLabel,
  gameModeLabels,
  sessionEndStatus,
} from '../../domain/session/gameState';
import { EventsPanel, useEventProposal } from './EventsPanel';
import { StateEditor } from './StateEditor';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, Dialog, EmptyState, Notice, Panel } from '../../ui/components';
import { locoStamps } from '../orders/orderRequest';
import { LocoSection, SetupView } from './SetupView';

function formatTime(iso: string | null): string {
  if (!iso) return '–';
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

export function SessionPage() {
  const current = useLiveQuery(() => sessionRepository.currentSession(), 'current-session');
  if (current.status === 'loading') return <p className="muted">Lädt …</p>;
  if (current.status === 'error')
    return <p role="alert">Der Betriebstag konnte nicht geladen werden.</p>;
  const session = current.value;
  if (!session) {
    return (
      <>
        <PageHeader kicker="Spielbetrieb" title="Betriebstag" />
        <div className="session-start">
          <EmptyState
            title="Kein Betriebstag offen"
            action={
              <Button
                variant="primary"
                icon="play"
                onClick={() => navigate({ name: 'sessionNew' })}
              >
                Neuen Betriebstag starten
              </Button>
            }
          >
            Wähle eine freigegebene Anlage und deinen Fuhrpark; die App lost Loks, Eigenschaften und
            die Aufstellung aus.
          </EmptyState>
          <EmptyState
            title="Szenario spielen"
            action={
              <Button icon="order" onClick={() => navigate({ name: 'scenarios' })}>
                Zu den Szenarien
              </Button>
            }
          >
            Eine kleine Geschichte mit vorgegebener Aufstellung und aufeinander aufbauenden
            Aufträgen, mit Schwierigkeit, Dauer und Bestzeit.
          </EmptyState>
        </div>
        <PastSessions />
      </>
    );
  }
  return <OpenSession key={session.id} session={session} />;
}

function OpenSession({ session }: { session: Session }) {
  const [confirming, setConfirming] = useState(false);
  const [ending, setEnding] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const system = findTrackSystem(session.trackSystemId);
  const history = useLiveQuery(
    () => sessionRepository.listHistory(session.id),
    `history-${session.id}-${session.revision}`,
  );
  const orders = useLiveQuery(
    () => orderRepository.listOrders(session.id),
    `orders-${session.id}-${session.revision}`,
  );
  const now = useNow();
  const orderList = orders.status === 'ready' ? orders.value : [];
  const openOrder = orderList.find((order) => order.status === 'selected');
  const completedCount = orderList.filter((order) => order.status === 'completed').length;
  const end = sessionEndStatus(session, completedCount, now);
  const free = session.mode === 'free';
  useEventProposal(session, orders.status === 'ready' ? orders.value : null);
  const player = currentPlayer(session.mode, session.players, completedCount);
  const draft = session.status === 'setup';
  const wagons = session.placements.length - session.setup.locomotives.length;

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
    <>
      <PageHeader
        kicker={draft ? 'Aufstellung – noch nicht verbindlich' : 'Laufender Betriebstag'}
        title={session.layoutName}
        description={
          <>
            {plural(session.setup.locomotives.length, 'Lok', 'Loks')} ·{' '}
            {plural(wagons, 'Wagen', 'Wagen')}
            {session.settings.dieRoll !== null && ` · W10: ${session.settings.dieRoll}`}
            {' · '}
            {gameModeLabels[session.mode]} · {endConditionLabel(session.settings.endCondition)}
            {end.progress && ` (${end.progress})`}
            {session.scenario && ` · „${session.scenario.name}“`}
            {session.settings.events?.enabled
              ? ` · Ereignisse ${session.settings.events.chance} %`
              : ' · Ereignisse aus'}
            {session.players && ` · Spieler: ${session.players.join(', ')}`}
            {player && (
              <>
                {' '}
                <Badge kind="order">Am Zug: {player}</Badge>
              </>
            )}
            {session.settings.wagonCount !== (session.settings.dieRoll ?? 0) + 7 &&
              session.settings.dieRoll !== null &&
              ' (ausdrücklich verringert)'}{' '}
            {draft ? (
              <Badge kind="order">Entwurf</Badge>
            ) : (
              <Badge kind="positive" icon="check">
                Bestätigt {formatTime(session.confirmedAt)}
              </Badge>
            )}
          </>
        }
        actions={
          draft ? (
            <>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await sessionRepository.discardDraft(session.id);
                    navigate({ name: 'sessionNew' });
                  }, 'Entwurf verworfen.')
                }
              >
                Verwerfen, zurück zur Aufstellung
              </Button>
              <Button
                variant="primary"
                icon="check"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                Aufstellung bestätigen
              </Button>
            </>
          ) : (
            <>
              {history.status === 'ready' && history.value.length > 0 && (
                <Button variant="ghost" icon="history" onClick={() => setShowHistory(true)}>
                  Verlauf
                </Button>
              )}
              <Button variant="danger" disabled={busy} onClick={() => setEnding(true)}>
                Betriebstag beenden
              </Button>
              {openOrder ? (
                <Button
                  variant="primary"
                  icon="order"
                  onClick={() => navigate({ name: 'activeOrder' })}
                >
                  Zum gewählten Auftrag
                </Button>
              ) : (
                <Button
                  variant={free ? 'secondary' : 'primary'}
                  icon="order"
                  onClick={() => navigate({ name: 'orders' })}
                >
                  {free ? 'Optional: Aufträge' : 'Aufträge anzeigen'}
                </Button>
              )}
            </>
          )
        }
      />

      {draft && session.scenario?.intro && (
        <p className="scenario-story">{session.scenario.intro}</p>
      )}
      {draft ? (
        <Notice title="Jetzt real aufstellen">
          Stelle die Fahrzeuge wie unten gezeigt auf die Anlage. Position 1 steht der Zufahrt am
          nächsten. Erst nach deiner Bestätigung gilt dieser Zustand als verbindlich. Die
          Aufstellung bleibt auch nach einem Neuladen erhalten.
        </Notice>
      ) : null}
      {!draft && end.reached && (
        <Notice tone="success" title="Spielende erreicht">
          {end.progress}.{' '}
          {openOrder
            ? 'Schließe den laufenden Auftrag ab oder brich ihn ab, dann beende den Betriebstag.'
            : 'Du kannst den Betriebstag jetzt beenden.'}
        </Notice>
      )}

      {system ? (
        draft ? (
          <SetupView
            content={session.layout}
            system={system}
            vehicles={session.vehicles}
            traits={session.traits}
            placements={session.placements}
            locomotives={session.setup.locomotives}
            compactedLocationIds={session.setup.compactedLocationIds}
          />
        ) : (
          <div className="stack">
            <LocoSection
              vehicles={session.vehicles}
              traits={session.traits}
              locomotives={session.setup.locomotives}
              stamps={locoStamps(session, orderList)}
            />
            <EventsPanel session={session} orders={orderList} />
            <StateEditor
              key={session.revision}
              inline
              session={session}
              system={system}
              initial={session.placements}
              title={openOrder ? 'Zwischenstand' : free ? 'Zustand' : 'Aufstellung'}
              intro={
                openOrder
                  ? 'Ein Auftrag ist offen: Ein geänderter Zustand gilt als Zwischenstand, die Musterlösung wird neu berechnet.'
                  : 'Passt die Aufstellung nicht zur realen Anlage, setze die Fahrzeuge um. Bisherige Angebote und Lösungen werden dann ungültig.'
              }
              confirmLabel="Zustand speichern"
              busy={busy}
              onConfirm={(placements) =>
                void run(async () => {
                  await gameRepository.recordState(
                    session.id,
                    session.revision,
                    placements,
                    system,
                  );
                }, 'Zustand gespeichert.')
              }
            />
          </div>
        )
      ) : (
        <Notice tone="warning">Gleissystem „{session.trackSystemId}“ ist nicht verfügbar.</Notice>
      )}

      {/* Verlauf nur auf Wunsch im eigenen Fenster (18.12.2026). */}
      <Dialog
        open={showHistory}
        title="Verlauf"
        onClose={() => setShowHistory(false)}
        footer={
          <Button variant="primary" onClick={() => setShowHistory(false)}>
            Schließen
          </Button>
        }
      >
        {history.status === 'ready' && (
          <ol className="history">
            {history.value.map((entry) => (
              <li key={entry.id} className="history__item">
                <span className="history__time">{formatTime(entry.at)}</span> {entry.summary}
              </li>
            ))}
          </ol>
        )}
      </Dialog>

      <Dialog
        open={confirming}
        title="Aufstellung bestätigen?"
        onClose={() => setConfirming(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Noch nicht
            </Button>
            <Button
              variant="primary"
              icon="check"
              onClick={() => {
                setConfirming(false);
                void run(
                  () => sessionRepository.confirmSetup(session.id, session.revision),
                  'Aufstellung bestätigt.',
                );
              }}
            >
              Ja, steht so auf der Anlage
            </Button>
          </>
        }
      >
        <p>
          Stehen alle {session.placements.length} Fahrzeuge so auf der realen Anlage? Danach gilt
          dieser Zustand als verbindlicher Ausgangspunkt des Betriebstags.
        </p>
      </Dialog>

      <Dialog
        open={ending}
        title="Betriebstag beenden?"
        onClose={() => setEnding(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEnding(false)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              disabled={Boolean(openOrder)}
              onClick={() => {
                setEnding(false);
                void run(
                  () => sessionRepository.endSession(session.id, session.revision),
                  'Betriebstag beendet.',
                );
              }}
            >
              Beenden
            </Button>
          </>
        }
      >
        {openOrder ? (
          <p>
            Ein Auftrag ist noch offen. Schließe ihn ab oder brich ihn ab und erfasse den
            Istzustand, bevor du den Betriebstag beendest.
          </p>
        ) : (
          <p>
            Der Betriebstag wird abgeschlossen und bleibt in der Historie erhalten. Die reale Anlage
            wird nicht verändert.
          </p>
        )}
      </Dialog>
    </>
  );
}

function PastSessions() {
  const sessions = useLiveQuery(() => sessionRepository.listSessions(), 'past-sessions');
  if (sessions.status !== 'ready') return null;
  const ended = sessions.value.filter((session) => session.status === 'ended');
  if (ended.length === 0) return null;
  return (
    <Panel title="Frühere Betriebstage">
      <ul className="history">
        {ended.slice(0, 10).map((session) => (
          <li key={session.id} className="history__item">
            <span className="history__time">{formatTime(session.confirmedAt)}</span>{' '}
            {session.layoutName} · {plural(session.setup.locomotives.length, 'Lok', 'Loks')} ·{' '}
            {plural(session.placements.length - session.setup.locomotives.length, 'Wagen', 'Wagen')}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
