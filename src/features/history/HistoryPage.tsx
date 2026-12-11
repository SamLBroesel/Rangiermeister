// Historie: alle Betriebstage mit Aufträgen, Fahrzeugen und Ereignissen. Keine Leistungswertung
// (docs/Spielregeln.md „Ende“).
import { navigate } from '../../app/navigation';
import { endConditionLabel, gameModeLabels } from '../../domain/session/gameState';
import { orderNumberLabel, type OrderStatus } from '../../domain/session/orderRecord';
import type { Session } from '../../domain/session/session';
import { plural } from '../../domain/text';
import { orderRepository, sessionRepository, useLiveQuery } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, EmptyState, Panel } from '../../ui/components';
import { vehicleLabel } from '../orders/orderRequest';

const statusLabels: Record<OrderStatus, string> = {
  selected: 'offen',
  completed: 'erledigt',
  aborted: 'abgebrochen',
  discarded: 'verworfen',
};

const sessionStatus: Record<Session['status'], string> = {
  setup: 'Aufstellung',
  active: 'läuft',
  ended: 'beendet',
};

function formatTime(iso: string | null): string {
  if (!iso) return '–';
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

export function HistoryPage() {
  const sessions = useLiveQuery(() => sessionRepository.listSessions(), 'history-sessions');
  if (sessions.status === 'loading') return <p className="muted">Lädt …</p>;
  if (sessions.status === 'error')
    return <p role="alert">Die Historie konnte nicht geladen werden.</p>;
  const list = sessions.value.filter((session) => session.status !== 'setup');
  return (
    <>
      <PageHeader
        kicker="Spielbetrieb"
        title="Historie"
        description="Betriebstage mit ihren Aufträgen und Ereignissen – ohne Punkte oder Wertung."
      />
      {list.length === 0 ? (
        <EmptyState
          title="Noch keine Betriebstage"
          action={
            <Button variant="primary" onClick={() => navigate({ name: 'sessionNew' })}>
              Neuen Betriebstag starten
            </Button>
          }
        >
          Bestätigte Betriebstage erscheinen hier mit allen Aufträgen und Ereignissen.
        </EmptyState>
      ) : (
        list.map((session) => <SessionHistory key={session.id} session={session} />)
      )}
    </>
  );
}

function SessionHistory({ session }: { session: Session }) {
  const data = useLiveQuery(
    async () => ({
      orders: await orderRepository.listOrders(session.id),
      events: await sessionRepository.listHistory(session.id),
    }),
    `history-${session.id}-${session.revision}`,
  );
  const orders = data.status === 'ready' ? data.value.orders : [];
  const events = data.status === 'ready' ? data.value.events : [];
  const done = orders.filter((order) => order.status === 'completed').length;
  const locos = session.setup.locomotives.map((entry) => vehicleLabel(session, entry.vehicleId));
  return (
    <Panel title={`${session.layoutName} · ${formatTime(session.confirmedAt)}`}>
      <p className="small">
        <Badge kind={session.status === 'ended' ? 'neutral' : 'positive'}>
          {sessionStatus[session.status]}
        </Badge>{' '}
        {gameModeLabels[session.mode]} · {endConditionLabel(session.settings.endCondition)} ·{' '}
        {plural(done, 'Auftrag', 'Aufträge')} erledigt · Loks: {locos.join(', ')} ·{' '}
        {plural(session.placements.length - locos.length, 'Wagen', 'Wagen')}
        {session.endedAt && ` · beendet ${formatTime(session.endedAt)}`}
      </p>
      {orders.length > 0 && (
        <table className="history-table">
          <caption className="visually-hidden">Aufträge</caption>
          <thead>
            <tr>
              <th scope="col">Nr.</th>
              <th scope="col">Auftrag</th>
              <th scope="col">Lok</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>{orderNumberLabel(order.number).replace('Auftrag ', '')}</td>
                <td>{order.offer.text}</td>
                <td>{order.locoId ? vehicleLabel(session, order.locoId) : '–'}</td>
                <td>{statusLabels[order.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <details className="history-details">
        <summary>{plural(events.length, 'Ereignis', 'Ereignisse')}</summary>
        <ol className="history">
          {events.map((entry) => (
            <li key={entry.id} className="history__item">
              <span className="history__time">{formatTime(entry.at)}</span> {entry.summary}
            </li>
          ))}
        </ol>
      </details>
    </Panel>
  );
}
