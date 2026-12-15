// Auftragsangebote aus dem bestätigten Zustand: nur Aufträge mit nachgewiesener, unabhängig
// nachgespielter Lösung unter den Lokeigenschaften. Mit der Wahl verfallen die übrigen Angebote.
import { useEffect, useState } from 'react';
import { navigate } from '../../app/navigation';
import { newSeed, seedFrom } from '../../domain/random';
import { orderNumberLabel, type OrderRecord } from '../../domain/session/orderRecord';
import { defaultOfferCount, traitText, type Session } from '../../domain/session/session';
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
import { Button, EmptyState, Notice, Panel, Segmented } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';
import { TraitBadge } from '../session/SetupView';
import { traitRule } from '../../domain/traits/traitRules';
import { goalSignature } from '../../domain/shunting/goal';
import { OrderCard } from './OrderCard';
import { contextRequest, vehicleLabel } from './orderRequest';
import { useOrderGeneration, useReevaluation, useVariantSearch } from './useOrderGeneration';
import { useNow } from '../../ui/useNow';
import { currentPlayer, endConditionLabel, sessionEndStatus } from '../../domain/session/gameState';
import { EventNotices, useEventProposal } from '../session/EventsPanel';

type Filter = 'all' | Difficulty;

/**
 * Letzte Angebote je Betriebstag, Zustand und Auswahl: Zurücknavigieren rechnet nicht neu. Der
 * Seed ist fest (Betriebstag, Zustand, Zahl der Aufträge), damit Neuladen keine neuen Angebote
 * zieht; neue gibt es nur nach einem erledigten, abgebrochenen oder verworfenen Auftrag.
 */
const cache = new Map<string, OrderResult>();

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

interface OffersTrait {
  locoId: string;
  traitId: string;
  option: 'repeatOrder' | 'redrawOffers';
}

/** Loks mit ihren Eigenschaften; Knopf für Eigenschaften, die auf der Angebotsseite wirken. */
function LocoStrip({
  session,
  orders,
  disabled,
  onTrait,
}: {
  session: Session;
  orders: readonly OrderRecord[];
  disabled: boolean;
  onTrait: (action: OffersTrait) => void;
}) {
  const completed = orders.some((order) => order.status === 'completed');
  return (
    <ul className="loco-strip" aria-label="Loks des Betriebstags">
      {session.setup.locomotives.map((entry) => {
        const vehicle = session.vehicles.find((v) => v.id === entry.vehicleId);
        const trait = session.traits.find((t) => t.id === entry.traitId);
        const rule = entry.traitId ? traitRule(entry.traitId) : undefined;
        const option = rule?.optionPage === 'offers' ? rule.option : undefined;
        const used = orders.some((order) =>
          order.traitUses.some((use) => use.traitId === entry.traitId),
        );
        const usable =
          (option === 'repeatOrder' && completed) || (option === 'redrawOffers' && !used);
        const name = vehicleLabel(session, entry.vehicleId);
        return (
          <li key={entry.vehicleId} className="loco-strip__item">
            <VehicleImage image={vehicle?.image ?? null} alt="" className="loco-strip__image" />
            <span className="loco-strip__body">
              <strong>{name}</strong>
              {trait && <TraitBadge trait={trait} />}
            </span>
            {trait &&
              (option === 'repeatOrder' || option === 'redrawOffers') &&
              usable &&
              !used && (
                <Button
                  size="small"
                  icon="undo"
                  disabled={disabled}
                  ariaLabel={`${trait.name} mit ${name} einsetzen`}
                  onClick={() =>
                    onTrait({ locoId: entry.vehicleId, traitId: entry.traitId, option })
                  }
                >
                  Einsetzen
                </Button>
              )}
          </li>
        );
      })}
    </ul>
  );
}

/** Plan B: einen erledigten Auftrag mit denselben Standorten neu aufbauen und mit der Lok übernehmen. */
function RepeatOrderPanel({
  session,
  orders,
  active,
  onClose,
}: {
  session: Session;
  orders: readonly OrderRecord[];
  active: OffersTrait;
  onClose: () => void;
}) {
  const completed = orders.filter((order) => order.status === 'completed');
  const { state, search, reset } = useVariantSearch();
  const [selecting, setSelecting] = useState(false);
  const trait = session.traits.find((t) => t.id === active.traitId);
  const name = vehicleLabel(session, active.locoId);
  const result = state.status === 'done' ? state.result : null;
  const variant = result?.status === 'ok' ? result.variants[0] : undefined;
  return (
    <Panel title={`Eigenschaft einsetzen: ${trait?.name ?? 'Plan B'}`}>
      <p className="small">
        {trait && traitText(trait)} Der Auftrag wird mit denselben Standorten aus dem aktuellen
        Zustand neu aufgebaut und mit {name} übernommen.
      </p>
      <ul className="variant-list">
        {completed.map((order) => (
          <li key={order.id} className="variant-list__item">
            <span>
              {orderNumberLabel(order.number)}: {order.offer.text}
            </span>
            <Button
              size="small"
              disabled={state.status === 'running' || selecting}
              onClick={() =>
                search({
                  ...contextRequest(session, orders, newSeed()),
                  kind: 'variants',
                  offer: order.offer,
                  locoId: active.locoId,
                  traitId: active.traitId,
                  option: 'repeatOrder',
                })
              }
            >
              Neu aufbauen
            </Button>
          </li>
        ))}
      </ul>
      <div className="button-row">
        <Button variant="ghost" onClick={onClose}>
          Schließen
        </Button>
      </div>
      {state.status === 'running' && (
        <p aria-live="polite">Auftrag wird neu aufgebaut, gelöst und geprüft …</p>
      )}
      {state.status === 'failed' && <Notice tone="warning">{state.message}</Notice>}
      {result && result.status !== 'ok' && (
        <Notice tone="warning">{result.message} Die Eigenschaft bleibt unverbraucht.</Notice>
      )}
      {variant && (
        <div className="order-grid">
          <OrderCard
            offer={variant}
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
                    .selectOrder(session.id, variant, {
                      traitId: active.traitId,
                      locoId: active.locoId,
                    })
                    .then(() => {
                      reset();
                      notify(`${trait?.name ?? 'Eigenschaft'} eingesetzt.`);
                      navigate({ name: 'activeOrder' });
                    })
                    .catch((error: unknown) => {
                      notifyError(error);
                      setSelecting(false);
                    });
                }}
              >
                Mit {name} übernehmen
              </Button>
            }
          />
        </div>
      )}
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
  const base = `${session.id}-${session.stateRevision}-${orders.length}`;
  const count = session.settings.offerCount ?? defaultOfferCount;
  const [filter, setFilter] = useState<Filter>('all');
  const [selecting, setSelecting] = useState(false);
  const [traitAction, setTraitAction] = useState<OffersTrait | null>(null);
  // Gelungene Planung: Angebote neu gezogen, nur mit dieser Lok lösbar.
  const redraw = traitAction?.option === 'redrawOffers' ? traitAction : null;
  const { state, start, cancel } = useOrderGeneration();
  const baseKey = `${base}-${filter}`;
  const requestKey = redraw ? `${baseKey}-redraw-${redraw.locoId}` : baseKey;
  const cachedResult = cache.get(requestKey) ?? null;
  const result =
    state.status === 'done' && state.requestKey === requestKey ? state.result : cachedResult;

  useEffect(() => {
    if (cachedResult) return;
    const previous = cache.get(baseKey);
    start(
      {
        ...contextRequest(session, orders, seedFrom(redraw ? `${base}-redraw` : base)),
        kind: 'offers',
        count,
        difficulties: filter === 'all' ? [] : [filter],
        ...(redraw
          ? {
              requireLocoId: redraw.locoId,
              excludeSignatures:
                previous?.status === 'ok'
                  ? previous.offers.map((offer) => goalSignature(offer.goal))
                  : [],
            }
          : {}),
      },
      requestKey,
    );
    // Neu starten nur bei geänderter Auswahl; cachedResult hängt davon ab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  useEffect(() => {
    if (state.status === 'done' && state.requestKey === requestKey) {
      cache.set(requestKey, state.result);
    }
  }, [state, requestKey]);

  const offers = result?.status === 'ok' ? result.offers : [];
  const running = state.status === 'running';
  const redrawTrait = redraw ? session.traits.find((t) => t.id === redraw.traitId) : undefined;

  return (
    <>
      <PageHeader
        kicker={`Betriebstag · Zustand Revision ${session.stateRevision}${progress ? ` · ${progress}` : ''}`}
        title="Auftragsangebote"
        description="Jedes Angebot hat eine im digitalen Modell gefundene und unabhängig nachgespielte Lösung. Ungeprüfte Aufgaben werden nie angeboten."
      />
      <LocoStrip
        session={session}
        orders={orders}
        disabled={running || selecting || traitAction !== null}
        onTrait={setTraitAction}
      />
      {traitAction?.option === 'repeatOrder' && (
        <RepeatOrderPanel
          session={session}
          orders={orders}
          active={traitAction}
          onClose={() => setTraitAction(null)}
        />
      )}
      {redraw && (
        <Notice tone="success" title={`${redrawTrait?.name ?? 'Eigenschaft'}: neue Angebote`}>
          Die bisherigen Angebote sind verworfen. Gezeigt werden nur Angebote, die mit{' '}
          {vehicleLabel(session, redraw.locoId)} lösbar sind; der gewählte Auftrag wird mit dieser
          Lok übernommen.{' '}
          <Button size="small" variant="ghost" onClick={() => setTraitAction(null)}>
            Doch nicht einsetzen
          </Button>
        </Notice>
      )}
      <div className="filter-bar">
        <Segmented<Filter>
          label="Schwierigkeit"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'easy', label: difficultyLabels.easy },
            { value: 'medium', label: difficultyLabels.medium },
            { value: 'hard', label: difficultyLabels.hard },
          ]}
        />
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
          {offers.length > 0 && offers.length < count && (
            <Notice tone="warning">
              Es wurden nur {offers.length} von {count} gewünschten Angeboten mit Lösungsnachweis
              gefunden. Es werden transparent weniger angezeigt, statt ungeprüfte Aufgaben
              aufzufüllen.
            </Notice>
          )}
          {offers.length === 0 ? (
            <EmptyState
              title="Keine passenden Aufträge"
              action={
                filter !== 'all' ? (
                  <Button onClick={() => setFilter('all')}>Filter zurücksetzen</Button>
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
                          .selectOrder(
                            session.id,
                            offer,
                            redraw ? { traitId: redraw.traitId, locoId: redraw.locoId } : undefined,
                          )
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
            {result.stats.examined} Kandidaten untersucht, {result.stats.solved} davon lösbar.
          </p>
        </>
      )}

      <Notice>
        Die Eignung der Loks berücksichtigt Länge, Standort und ihre Eigenschaft. Mit der Übernahme
        eines Auftrags verfallen die übrigen Angebote.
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
