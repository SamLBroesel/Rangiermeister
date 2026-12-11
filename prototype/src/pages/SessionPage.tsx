import { useState } from 'react';
import { useDemo } from '../app/DemoContext';
import { navigate } from '../app/navigation';
import { PageHeader } from '../components/AppShell';
import { LocomotiveWithTrait, TrackStrip } from '../components/game';
import {
  Badge,
  Button,
  DemoTag,
  Dialog,
  EmptyState,
  Icon,
  Notice,
  Panel,
  StatTile,
} from '../components/ui';
import { modeName } from '../data/modes';
import { demoLayout, eventDefinitions } from '../data/repository';
import { pick, createRandom } from '../mocks/simulation';

export function SessionPage() {
  const { session, activeOrder, offers, endSession, triggerEvent, notify } = useDemo();
  const [endOpen, setEndOpen] = useState(false);
  const [eventText, setEventText] = useState<string | null>(null);

  if (!session) {
    return (
      <EmptyState
        title="Kein laufender Betriebstag"
        action={
          <Button variant="primary" icon="play" onClick={() => navigate('sessionNew')}>
            Neuen Betriebstag starten
          </Button>
        }
      >
        <p>Starte einen Betriebstag, um Aufträge zu erhalten.</p>
      </EmptyState>
    );
  }

  const wagonCount = Object.values(session.occupancy).reduce((sum, list) => sum + list.length, 0);
  const { settings } = session;
  const endText =
    settings.endCondition === 'free'
      ? 'frei'
      : settings.endCondition === 'orderCount'
        ? `${session.completedOrders} von ${settings.endOrderCount} Aufträgen`
        : `nach ${settings.endDurationMinutes} min`;

  const drawEvent = () => {
    const pool = settings.eventsEnabled
      ? eventDefinitions.filter((e) => settings.enabledEvents.includes(e.id))
      : eventDefinitions;
    const event = pick(pool, createRandom(Date.now()));
    setEventText(`${event.name}: ${event.effect}`);
  };

  return (
    <>
      <PageHeader
        kicker={`Betriebstag seit ${session.startedAt} Uhr`}
        title={session.layoutName}
        description={
          <>
            Modus {modeName(settings.mode)}
            {settings.players.length > 1 && (
              <>
                {' '}
                · Am Zug: <strong>{settings.players[session.activePlayerIndex]}</strong>
              </>
            )}
          </>
        }
        actions={
          activeOrder ? (
            <Button variant="primary" icon="switch" onClick={() => navigate('activeOrder')}>
              Aktiven Auftrag öffnen
            </Button>
          ) : (
            <Button variant="primary" icon="order" onClick={() => navigate('orders')}>
              Aufträge ({offers.length})
            </Button>
          )
        }
      />

      <div className="stat-row">
        <StatTile label="Aufträge erledigt" value={session.completedOrders} />
        <StatTile
          label="Wagen auf der Anlage"
          value={wagonCount}
          hint={`7 + W10 (${session.dieRoll})`}
        />
        <StatTile label="Loks im Einsatz" value={session.locomotives.length} />
        <StatTile label="Spielende" value={endText} />
      </div>

      <div className="two-col">
        <div className="stack">
          <Panel title="Loks und Eigenschaften">
            <div className="loco-row loco-row--stacked">
              {session.locomotives.map((entry) => (
                <LocomotiveWithTrait key={entry.locomotiveId} entry={entry} />
              ))}
            </div>
          </Panel>
          <Panel title="Bestätigter Anlagenzustand" actions={<DemoTag>Beispielbelegung</DemoTag>}>
            <div className="track-list">
              {demoLayout.locations.map((location) => (
                <TrackStrip
                  key={location.id}
                  location={location}
                  wagonIds={session.occupancy[location.id] ?? []}
                  compact
                />
              ))}
            </div>
            <div className="panel__footer-actions">
              <Button
                size="small"
                icon="edit"
                onClick={() =>
                  notify(
                    'Korrekturmodus: In der fertigen App werden Wagen per Ziehen oder Liste umgesetzt; alte Lösungen werden ungültig.',
                  )
                }
              >
                Zustand korrigieren
              </Button>
            </div>
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Ereignisse">
            {settings.eventsEnabled ? (
              <p className="small">
                Aktiv: {settings.enabledEvents.length} Ereignisarten. Auslösung zwischen Aufträgen.
              </p>
            ) : (
              <p className="small muted">
                Ereignisse sind für diesen Betriebstag ausgeschaltet. Zur Vorschau kann eins gezogen
                werden.
              </p>
            )}
            <Button
              icon="light"
              onClick={drawEvent}
              disabled={activeOrder !== null}
              title={activeOrder ? 'Nicht während eines unbestätigten Auftrags' : undefined}
            >
              Ereignis ziehen (Demo)
            </Button>
            {activeOrder && (
              <p className="small muted">Kein Ereignis während eines unbestätigten Auftrags.</p>
            )}
          </Panel>
          <Panel title="Historie">
            <ol className="history">
              {session.history.map((entry) => (
                <li key={entry.id} className={`history__item history__item--${entry.kind}`}>
                  <span className="history__time">{entry.time}</span>
                  <Badge
                    kind={
                      entry.kind === 'order'
                        ? 'order'
                        : entry.kind === 'event'
                          ? 'position'
                          : entry.kind === 'setup'
                            ? 'location'
                            : 'neutral'
                    }
                  >
                    {entry.kind === 'order'
                      ? 'Auftrag'
                      : entry.kind === 'event'
                        ? 'Ereignis'
                        : entry.kind === 'setup'
                          ? 'Aufbau'
                          : 'Korrektur'}
                  </Badge>
                  <span className="history__text">{entry.text}</span>
                </li>
              ))}
            </ol>
            <p className="small muted">Die Historie enthält keine Leistungswertung.</p>
          </Panel>
          <Button variant="danger" icon="close" onClick={() => setEndOpen(true)}>
            Betriebstag beenden
          </Button>
        </div>
      </div>

      <Dialog
        open={eventText !== null}
        title="Ereignis"
        onClose={() => setEventText(null)}
        footer={
          <>
            <Button onClick={() => setEventText(null)}>Überspringen</Button>
            <Button
              variant="primary"
              icon="check"
              onClick={() => {
                if (eventText) triggerEvent(`Ereignis ${eventText}`);
                setEventText(null);
              }}
            >
              Umgesetzt
            </Button>
          </>
        }
      >
        <div className="event-card">
          <Icon name="light" size={28} />
          <p>{eventText}</p>
        </div>
        <p className="small muted">
          Ereignisse, die Fahrzeuge oder Regeln ändern, machen offene Angebote ungültig. Keine
          Hardwaresteuerung.
        </p>
      </Dialog>

      <Dialog
        open={endOpen}
        title="Betriebstag beenden?"
        onClose={() => setEndOpen(false)}
        footer={
          <>
            <Button onClick={() => setEndOpen(false)}>Weiterspielen</Button>
            <Button
              variant="danger"
              onClick={() => {
                endSession();
                setEndOpen(false);
                notify('Betriebstag beendet (Demo).');
                navigate('home');
              }}
            >
              Beenden
            </Button>
          </>
        }
      >
        {activeOrder ? (
          <Notice tone="warning">
            Auftrag {activeOrder.order.number} läuft noch. Er wird abgebrochen; der Istzustand muss
            erfasst werden.
          </Notice>
        ) : (
          <p>{session.completedOrders} Aufträge wurden bestätigt. Die Historie bleibt erhalten.</p>
        )}
      </Dialog>
    </>
  );
}
