// Auftragsangebote aus dem bestätigten Zustand: nur Aufträge mit nachgewiesener, unabhängig
// nachgespielter Lösung unter den Lokeigenschaften. Mit der Wahl verfallen die übrigen Angebote.
import { useEffect, useState } from 'react';
import { navigate } from '../../app/navigation';
import { newSeed } from '../../domain/random';
import { orderNumberLabel, type OrderRecord } from '../../domain/session/orderRecord';
import type { Session } from '../../domain/session/session';
import { difficultyLabels, type Difficulty } from '../../domain/shunting/order';
import type { OrderResult } from '../../generator/orders';
import { notify, notifyError } from '../../app/toasts';
import {
  gameRepository,
  orderRepository,
  sessionRepository,
  useLiveQuery,
} from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Button, EmptyState, Notice, Panel, Segmented, Stepper, Tag } from '../../ui/components';
import { OrderCard } from './OrderCard';
import { contextRequest, vehicleLabel } from './orderRequest';
import { useOrderGeneration, useReevaluation } from './useOrderGeneration';
import { useNow } from '../../ui/useNow';
import { currentPlayer, endConditionLabel, sessionEndStatus } from '../../domain/session/gameState';
import { EventNotices, useEventProposal } from '../session/EventsPanel';

type Filter = 'all' | Difficulty;

interface OfferSettings {
  filter: Filter;
  count: number;
  seed: number;
}

/** Letzte Angebote je Betriebstag und Revision: Zurücknavigieren rechnet nicht neu. */
const cache = new Map<string, { settings: OfferSettings; result: OrderResult }>();

export function OrdersPage() {
  const current = useLiveQuery(() => sessionRepository.currentSession(), 'current-session');
  if (current.status === 'loading') return <p className="muted">Lädt …</p>;
  if (current.status === 'error') {
    return <p role="alert">Der Betriebstag konnte nicht geladen werden.</p>;
  }
  const session = current.value;
  if (session?.status !== 'active') {
    return (
      <>
        <PageHeader kicker="Spielbetrieb" title="Aufträge" />
        <EmptyState
          title="Kein bestätigter Betriebstag"
          action={
            <Button variant="primary" onClick={() => navigate({ name: 'session' })}>
              Zum Betriebstag
            </Button>
          }
        >
          Aufträge entstehen aus dem bestätigten Anlagenzustand eines laufenden Betriebstags.
        </EmptyState>
      </>
    );
  }
  return <SessionOrders session={session} />;
}

function SessionOrders({ session }: { session: Session }) {
  const orders = useLiveQuery(
    () => orderRepository.listOrders(session.id),
    `orders-${session.id}-${session.revision}`,
  );
  useEventProposal(session, orders.status === 'ready' ? orders.value : null);
  if (orders.status !== 'ready') return <p className="muted">Lädt …</p>;
  const open = orders.value.find((order) => order.status === 'selected');
  if (open) return <OpenOrder session={session} order={open} />;
  return <OffersOrEnd session={session} orders={orders.value} />;
}

function OffersOrEnd({ session, orders }: { session: Session; orders: readonly OrderRecord[] }) {
  const now = useNow();
  const completed = orders.filter((order) => order.status === 'completed').length;
  const end = sessionEndStatus(session, completed, now);
  if (end.reached) {
    return (
      <>
        <PageHeader kicker="Auftragsübersicht" title="Spielende erreicht" />
        <EmptyState
          title={
            session.scenario
              ? `Szenario „${session.scenario.name}“ abgeschlossen`
              : endConditionLabel(session.settings.endCondition)
          }
          action={
            <Button variant="primary" onClick={() => navigate({ name: 'session' })}>
              Zum Betriebstag
            </Button>
          }
        >
          {end.progress}. Es werden keine neuen Aufträge mehr angeboten; beende den Betriebstag auf
          der Betriebstagsseite.
        </EmptyState>
      </>
    );
  }
  const player = currentPlayer(session.mode, session.players, completed);
  const progress =
    [end.progress, player && `Am Zug: ${player}`].filter(Boolean).join(' · ') || null;
  if ((session.events ?? []).some((event) => event.status === 'proposed')) {
    return (
      <>
        <PageHeader kicker="Auftragsübersicht" title="Ereignis offen" />
        <EventNotices session={session} orders={orders} />
        <Button variant="primary" onClick={() => navigate({ name: 'session' })}>
          Zum Betriebstag
        </Button>
      </>
    );
  }
  if (session.scenario) {
    return (
      <>
        <EventNotices session={session} orders={orders} />
        <ScenarioStepOffer
          key={`${session.scenario.progress}-${session.stateRevision}`}
          session={session}
          orders={orders}
          progress={progress}
        />
      </>
    );
  }
  return (
    <>
      <EventNotices session={session} orders={orders} />
      <Offers
        key={`${session.id}-${session.stateRevision}-${orders.length}`}
        session={session}
        orders={orders}
        progress={progress}
      />
      <PlanB session={session} orders={orders} />
    </>
  );
}

/** Szenario: nur der nächste Schritt, mit unverändertem Ziel neu gelöst und geprüft. */
function ScenarioStepOffer({
  session,
  orders,
  progress,
}: {
  session: Session;
  orders: readonly OrderRecord[];
  progress: string | null;
}) {
  const scenario = session.scenario;
  const index = scenario?.progress ?? 0;
  const step = scenario?.steps[index];
  const { state, run } = useReevaluation();
  const [busy, setBusy] = useState(false);
  const requestId = `${session.id}-s${index}-r${session.stateRevision}`;
  useEffect(() => {
    if (!step) return;
    run({
      ...contextRequest(session, orders, newSeed()),
      kind: 'reevaluate',
      offer: step.offer,
      id: requestId,
    });
    // Je Schritt und Zustand einmal rechnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);
  if (!scenario || !step) return null;
  const result = state.status === 'done' && state.requestId === requestId ? state.result : null;
  const skip = (reason: string) => {
    setBusy(true);
    gameRepository
      .skipScenarioStep(session.id, session.revision, reason)
      .then(() => notify('Szenarioauftrag übersprungen.'))
      .catch(notifyError)
      .finally(() => setBusy(false));
  };
  return (
    <>
      <PageHeader
        kicker={`Szenario „${scenario.name}“${progress ? ` · ${progress}` : ''}`}
        title={`Szenarioauftrag ${index + 1} von ${scenario.steps.length}`}
        {...(result?.status === 'solved' ? {} : { description: step.text })}
      />
      {state.status === 'running' && (
        <p aria-live="polite">
          Der Szenarioauftrag wird aus dem aktuellen Zustand gelöst und geprüft …
        </p>
      )}
      {state.status === 'failed' && <Notice tone="warning">{state.message}</Notice>}
      {result?.status === 'satisfied' && (
        <Notice tone="success" title="Ziel bereits erfüllt">
          Der aktuelle Zustand erfüllt diesen Szenarioauftrag schon.{' '}
          <Button size="small" disabled={busy} onClick={() => skip('Ziel bereits erfüllt.')}>
            Als erfüllt weiter
          </Button>
        </Notice>
      )}
      {(result?.status === 'none' || result?.status === 'invalid') && (
        <Notice tone="warning" title="Keine geprüfte Lösung">
          {result.message} Korrigiere den Zustand auf der Betriebstagsseite oder überspringe den
          Schritt.{' '}
          <Button
            size="small"
            disabled={busy}
            onClick={() => skip('Aus dem aktuellen Zustand nicht lösbar.')}
          >
            Überspringen
          </Button>
        </Notice>
      )}
      {result?.status === 'solved' && (
        <div className="order-grid">
          <OrderCard
            offer={result.offer}
            number={index + 1}
            content={session.layout}
            vehicles={session.vehicles}
            footer={
              <Button
                variant="primary"
                icon="check"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  orderRepository
                    .selectOrder(session.id, result.offer, undefined, { scenarioStep: index })
                    .then(() => navigate({ name: 'activeOrder' }))
                    .catch((error: unknown) => {
                      notifyError(error);
                      setBusy(false);
                    });
                }}
              >
                Szenarioauftrag übernehmen
              </Button>
            }
          />
        </div>
      )}
    </>
  );
}

/** Plan B: einmal je Betriebstag einen erledigten Auftrag erneut wählen (neu gelöst und geprüft). */
function PlanB({ session, orders }: { session: Session; orders: readonly OrderRecord[] }) {
  const owner = session.setup.locomotives.find((entry) => entry.traitId === 'trait-06');
  const used = orders.some((order) => order.traitUses.some((use) => use.traitId === 'trait-06'));
  const completed = orders.filter((order) => order.status === 'completed');
  const { state, run, reset } = useReevaluation();
  const [selecting, setSelecting] = useState(false);
  if (!owner || completed.length === 0) return null;
  const name = vehicleLabel(session, owner.vehicleId);
  const result = state.status === 'done' ? state.result : null;
  return (
    <Panel title="Plan B">
      {used ? (
        <p className="small muted">Plan B wurde in diesem Betriebstag bereits eingesetzt.</p>
      ) : (
        <>
          <p className="small">
            {name} darf einmal je Betriebstag einen erledigten Auftrag erneut wählen, wenn er im
            aktuellen Zustand nicht erfüllt und lösbar ist <Tag>Regel-Entwurf</Tag>
          </p>
          <ul className="variant-list">
            {completed.map((order) => (
              <li key={order.id} className="variant-list__item">
                <span>
                  {orderNumberLabel(order.number)}: {order.offer.text}
                </span>
                <Button
                  size="small"
                  disabled={state.status === 'running'}
                  onClick={() =>
                    run({
                      ...contextRequest(session, orders, newSeed()),
                      kind: 'reevaluate',
                      offer: order.offer,
                      id: crypto.randomUUID(),
                      derivedFrom: {
                        fromOfferId: order.offer.id,
                        traitId: 'trait-06',
                        option: 'repeatOrder',
                      },
                    })
                  }
                >
                  Erneut prüfen
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {state.status === 'running' && (
        <p aria-live="polite">Auftrag wird neu gelöst und geprüft …</p>
      )}
      {state.status === 'failed' && <Notice tone="warning">{state.message}</Notice>}
      {result?.status === 'satisfied' && (
        <Notice>Das Ziel dieses Auftrags ist im aktuellen Zustand bereits erfüllt.</Notice>
      )}
      {(result?.status === 'none' || result?.status === 'invalid') && (
        <Notice tone="warning">{result.message}</Notice>
      )}
      {result?.status === 'solved' &&
        (result.offer.eligibleLocoIds.includes(owner.vehicleId) ? (
          <div className="order-grid">
            <OrderCard
              offer={result.offer}
              number={orders.length + 1}
              content={session.layout}
              vehicles={session.vehicles}
              footer={
                <Button
                  variant="primary"
                  icon="check"
                  disabled={selecting}
                  onClick={() => {
                    setSelecting(true);
                    orderRepository
                      .selectOrder(session.id, result.offer, {
                        traitId: 'trait-06',
                        locoId: owner.vehicleId,
                      })
                      .then(() => {
                        reset();
                        notify('Plan B eingesetzt.');
                        navigate({ name: 'activeOrder' });
                      })
                      .catch((error: unknown) => {
                        notifyError(error);
                        setSelecting(false);
                      });
                  }}
                >
                  Mit Plan B übernehmen
                </Button>
              }
            />
          </div>
        ) : (
          <Notice tone="warning">
            Der Auftrag ist aus dem aktuellen Zustand mit {name} nicht lösbar.
          </Notice>
        ))}
    </Panel>
  );
}

function OpenOrder({ session, order }: { session: Session; order: OrderRecord }) {
  return (
    <>
      <PageHeader kicker="Auftragsübersicht" title="Auftrag gewählt" />
      <Notice title={`${orderNumberLabel(order.number)} ist gewählt`}>
        Die übrigen Angebote wurden bei der Auswahl verworfen. Neue Angebote entstehen, sobald
        dieser Auftrag abgeschlossen oder verworfen ist.
      </Notice>
      <div className="order-grid">
        <OrderCard
          offer={order.offer}
          number={order.number}
          kind="Auftrag"
          content={session.layout}
          vehicles={session.vehicles}
          footer={
            <Button
              variant="primary"
              icon="order"
              onClick={() => navigate({ name: 'activeOrder' })}
            >
              Zum gewählten Auftrag
            </Button>
          }
        />
      </div>
    </>
  );
}

function Offers({
  session,
  orders,
  progress,
}: {
  session: Session;
  orders: readonly OrderRecord[];
  progress: string | null;
}) {
  const cacheKey = `${session.id}-${session.stateRevision}`;
  const cached = cache.get(cacheKey);
  const [settings, setSettings] = useState<OfferSettings>(
    cached?.settings ?? { filter: 'all', count: 3, seed: newSeed() },
  );
  const [selecting, setSelecting] = useState(false);
  // Gelungene Planung: immer mindestens zwei Angebote zur Wahl.
  const minCount = session.setup.locomotives.some((entry) => entry.traitId === 'trait-10') ? 2 : 1;
  const { state, start, cancel } = useOrderGeneration();
  const requestKey = `${cacheKey}-${settings.filter}-${settings.count}-${settings.seed}`;
  const cachedResult =
    cached && JSON.stringify(cached.settings) === JSON.stringify(settings) ? cached.result : null;
  const result =
    state.status === 'done' && state.requestKey === requestKey ? state.result : cachedResult;

  useEffect(() => {
    if (cachedResult) return;
    start(
      {
        ...contextRequest(session, orders, settings.seed),
        kind: 'offers',
        count: Math.max(minCount, settings.count),
        difficulties: settings.filter === 'all' ? [] : [settings.filter],
      },
      requestKey,
    );
    // Neu starten nur bei geänderten Einstellungen; cachedResult hängt davon ab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  useEffect(() => {
    if (state.status === 'done' && state.requestKey === requestKey) {
      cache.set(cacheKey, { settings, result: state.result });
    }
  }, [state, requestKey, cacheKey, settings]);

  const offers = result?.status === 'ok' ? result.offers : [];
  const running = state.status === 'running';

  return (
    <>
      <PageHeader
        kicker={`Betriebstag · Zustand Revision ${session.stateRevision}${progress ? ` · ${progress}` : ''}`}
        title="Auftragsangebote"
        description="Jedes Angebot hat eine im digitalen Modell gefundene und unabhängig nachgespielte Lösung. Ungeprüfte Aufgaben werden nie angeboten."
      />
      <div className="filter-bar">
        <Segmented<Filter>
          label="Schwierigkeit"
          value={settings.filter}
          onChange={(filter) => setSettings((old) => ({ ...old, filter }))}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'easy', label: difficultyLabels.easy },
            { value: 'medium', label: difficultyLabels.medium },
            { value: 'hard', label: difficultyLabels.hard },
          ]}
        />
        <div className="inline-field">
          <span>Angebote</span>
          <Stepper
            label="Anzahl Angebote"
            value={settings.count}
            min={minCount}
            max={5}
            onChange={(count) => setSettings((old) => ({ ...old, count }))}
          />
        </div>
        <Button
          icon="undo"
          disabled={running}
          onClick={() => setSettings((old) => ({ ...old, seed: newSeed() }))}
        >
          Neue Angebote
        </Button>
      </div>

      {running && (
        <Notice title="Aufträge werden geprüft …">
          <span aria-live="polite">
            {state.progress
              ? `${state.progress.examined} Kandidaten untersucht, ${state.progress.found} mit Lösungsnachweis.`
              : 'Der Solver sucht Lösungen im Rangiermodell.'}
          </span>{' '}
          <Button variant="ghost" onClick={cancel}>
            Abbrechen
          </Button>
        </Notice>
      )}
      {state.status === 'failed' && (
        <Notice tone="warning" title="Generator abgebrochen">
          {state.message}
        </Notice>
      )}
      {result?.status === 'invalid' && (
        <Notice tone="warning" title="Keine Aufträge möglich">
          {result.message}
        </Notice>
      )}

      {result?.status === 'ok' && !running && (
        <>
          {offers.length > 0 && offers.length < settings.count && (
            <Notice tone="warning">
              Es wurden nur {offers.length} von {settings.count} gewünschten Angeboten mit
              Lösungsnachweis gefunden. Es werden transparent weniger angezeigt, statt ungeprüfte
              Aufgaben aufzufüllen.
            </Notice>
          )}
          {offers.length === 0 ? (
            <EmptyState
              title="Keine passenden Aufträge"
              action={
                settings.filter !== 'all' ? (
                  <Button onClick={() => setSettings((old) => ({ ...old, filter: 'all' }))}>
                    Filter zurücksetzen
                  </Button>
                ) : undefined
              }
            >
              Für diesen Zustand wurde kein Auftrag mit Lösungsnachweis gefunden. Filter ändern,
              Zustand korrigieren oder ohne Pflichtaufträge weiterspielen.
            </EmptyState>
          ) : (
            <div className="order-grid">
              {offers.map((offer, index) => (
                <OrderCard
                  key={offer.id}
                  offer={offer}
                  number={index + 1}
                  content={session.layout}
                  vehicles={session.vehicles}
                  footer={
                    <Button
                      variant="primary"
                      icon="check"
                      disabled={selecting}
                      onClick={() => {
                        setSelecting(true);
                        orderRepository
                          .selectOrder(session.id, offer)
                          .then((order) => {
                            notify(
                              `${orderNumberLabel(order.number)} übernommen, übrige Angebote verworfen.`,
                            );
                            navigate({ name: 'activeOrder' });
                          })
                          .catch((error: unknown) => {
                            notifyError(error);
                            setSelecting(false);
                          });
                      }}
                    >
                      Diesen Auftrag übernehmen
                    </Button>
                  }
                />
              ))}
            </div>
          )}
          <p className="small muted">
            {result.stats.examined} Kandidaten untersucht: {result.stats.solved} lösbar,{' '}
            {result.stats.unsolvable} im Modell unlösbar, {result.stats.unknown} ohne Ergebnis im
            Zeitbudget (nicht angeboten)
            {result.stats.filtered > 0 &&
              `, ${result.stats.filtered} durch den Filter ausgeblendet`}
            {result.timedOut && '; Gesamtzeit erreicht'}.
          </p>
        </>
      )}

      <Notice>
        Die Eignung der Loks berücksichtigt Länge, Standort und ihre Eigenschaft (Regeln im
        Entwurf). Mit der Übernahme eines Auftrags verfallen die übrigen Angebote.
      </Notice>

      <Panel title="Was das Rangiermodell annimmt">
        <ul className="model-limits">
          <li>
            Fahrzeuge stehen nur auf Gleisen ohne Weichen. Ein Verband muss nach jeder Fahrt
            vollständig in ein Gleis passen (Länge über Puffer, abzüglich Freihaltebereich).
            Zwischendurch darf auch auf weichenfreien Gleisen ohne Standort geparkt werden, etwa um
            mit der Lok einen Wagen zu umfahren.
          </li>
          <li>
            Kuppeln und Entkuppeln ist überall möglich, alle Kupplungen gelten als kompatibel.
          </li>
          <li>
            Eine Lok schiebt alles vor sich mit und zieht beliebig viele Wagen. Andere Loks werden
            nicht geschleppt.
          </li>
          <li>
            Am Ende eines Auftrags stehen alle Fahrzeuge in Standorten, und keine Lok ist
            eingesperrt: Zwischen ihr und mindestens einer Zufahrt ihres Gleises stehen keine Wagen
            (Loks zählen nicht, sie fahren selbst weg). Nicht genannte Wagen dürfen bewegt werden
            und beliebig in Standorten stehen.
          </li>
          <li>
            „Fahrten“ zählen Bewegungen einer Lok von Gleis zu Gleis. Die Schwierigkeit (bis 4
            leicht, 5–10 mittel, darüber schwer) ist ein Entwurf.
          </li>
          <li>
            Ein Nachweis gilt für das digitale Modell. Er schützt nicht vor Messfehlern, Entgleisung
            oder Kupplungsproblemen auf der realen Anlage.
          </li>
        </ul>
      </Panel>
    </>
  );
}
