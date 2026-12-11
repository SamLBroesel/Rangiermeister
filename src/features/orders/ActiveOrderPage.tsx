// Gewählter Auftrag: Lok wählen (mit Begründung für ungeeignete Loks), positive Eigenschaft der
// Lok einsetzen (jede Variante neu gelöst und geprüft) und optional die Musterlösung schrittweise
// aufdecken. Nach dem realen Rangieren erfasst der Spieler den Istzustand: Abschluss (Ziel muss
// erfüllt sein), Zwischenstand (Lösungen werden neu berechnet) oder Abbruch.
import { useEffect, useMemo, useState } from 'react';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import { newSeed } from '../../domain/random';
import { placementsFromState, solutionEndState } from '../../domain/session/gameState';
import {
  currentSolutions,
  orderNumberLabel,
  type OrderRecord,
} from '../../domain/session/orderRecord';
import type { Session } from '../../domain/session/session';
import { describeSolution } from '../../domain/shunting/describe';
import { buildNetwork } from '../../domain/shunting/network';
import {
  difficultyLabels,
  orderFamilyLabels,
  type OrderOffer,
  type OrderSolution,
} from '../../domain/shunting/order';
import { createModel, stateFromPlacements } from '../../domain/shunting/state';
import { traitEnvironment, traitRule, type TraitOption } from '../../domain/traits/traitRules';
import { plural } from '../../domain/text';
import { slotLabels } from '../../generator/variants';
import { findTrackSystem } from '../../library/trackSystems';
import {
  gameRepository,
  orderRepository,
  sessionRepository,
  useLiveQuery,
} from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, Dialog, EmptyState, Notice, Panel, Tag } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';
import { TraitBadge } from '../session/SetupView';
import { EventNotices } from '../session/EventsPanel';
import { StateEditor } from '../session/StateEditor';
import { OrderCard } from './OrderCard';
import { contextRequest, vehicleLabel } from './orderRequest';
import { useReevaluation, useVariantSearch } from './useOrderGeneration';

export function ActiveOrderPage() {
  const current = useLiveQuery(() => sessionRepository.currentSession(), 'current-session');
  if (current.status === 'loading') return <p className="muted">Lädt …</p>;
  if (current.status === 'error') {
    return <p role="alert">Der Betriebstag konnte nicht geladen werden.</p>;
  }
  const session = current.value;
  if (session?.status !== 'active') {
    return (
      <EmptyState
        title="Kein laufender Betriebstag"
        action={<Button onClick={() => navigate({ name: 'session' })}>Zum Betriebstag</Button>}
      >
        Aufträge gibt es nur in einem bestätigten Betriebstag.
      </EmptyState>
    );
  }
  return <SessionOrder session={session} />;
}

function SessionOrder({ session }: { session: Session }) {
  const orders = useLiveQuery(
    () => orderRepository.listOrders(session.id),
    `orders-${session.id}-${session.revision}`,
  );
  if (orders.status !== 'ready') return <p className="muted">Lädt …</p>;
  const order = orders.value.find((entry) => entry.status === 'selected');
  if (!order) {
    return (
      <EmptyState
        title="Kein Auftrag gewählt"
        action={
          <Button variant="primary" icon="order" onClick={() => navigate({ name: 'orders' })}>
            Auftrag auswählen
          </Button>
        }
      >
        Wähle in der Auftragsübersicht eines der geprüften Angebote.
      </EmptyState>
    );
  }
  return <OrderView key={order.id} session={session} order={order} orders={orders.value} />;
}

function OrderView({
  session,
  order,
  orders,
}: {
  session: Session;
  order: OrderRecord;
  orders: readonly OrderRecord[];
}) {
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [capture, setCapture] = useState<'complete' | 'record' | 'abort' | null>(null);
  const offer = order.offer;
  const system = findTrackSystem(session.trackSystemId);
  const solutions = currentSolutions(order, session.stateRevision);
  const chosen = order.locoId && solutions ? solutions[order.locoId] : undefined;
  const label = (id: string) => vehicleLabel(session, id);

  const run = async (action: () => Promise<unknown>, message?: string) => {
    setBusy(true);
    try {
      await action();
      if (message) notify(message);
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        kicker={[
          orderNumberLabel(order.number),
          order.scenarioStep !== undefined && `Szenarioauftrag ${order.scenarioStep + 1}`,
          order.playerName && `am Zug: ${order.playerName}`,
          'gewählt',
        ]
          .filter(Boolean)
          .join(' · ')}
        title={orderFamilyLabels[offer.family]}
        description={offer.text}
        actions={
          <Button variant="ghost" disabled={busy} onClick={() => setDiscarding(true)}>
            Auswahl verwerfen
          </Button>
        }
      />
      <EventNotices session={session} orders={orders} />
      {order.traitUses.length > 0 && (
        <Notice tone="success">
          {order.traitUses
            .map((use) => session.traits.find((trait) => trait.id === use.traitId)?.name)
            .filter(Boolean)
            .join(', ')}{' '}
          eingesetzt. Ursprünglicher Auftrag: {order.originalOffer.text}
        </Notice>
      )}
      <div className="order-grid">
        <OrderCard
          offer={offer}
          number={order.number}
          kind="Auftrag"
          content={session.layout}
          vehicles={session.vehicles}
        />
      </div>

      {!solutions && <Recompute session={session} order={order} orders={orders} />}
      <LocoChoice session={session} order={order} solutions={solutions} busy={busy} run={run} />
      {order.locoId && solutions && (
        <TraitPanel session={session} order={order} orders={orders} busy={busy} run={run} />
      )}
      <SampleSolution session={session} order={order} solution={chosen} run={run} />

      {capture && system ? (
        <StateEditor
          key={`${capture}-${session.stateRevision}-${chosen ? 'solved' : 'open'}`}
          session={session}
          system={system}
          initial={
            capture === 'complete' ? expectedEnd(session, system, chosen) : session.placements
          }
          title={
            capture === 'complete'
              ? 'Ausführung bestätigen'
              : capture === 'record'
                ? 'Zwischenstand erfassen'
                : 'Auftrag abbrechen'
          }
          intro={
            capture === 'complete'
              ? 'Vorbelegt ist der Endzustand der Musterlösung. Passe ihn an, falls du anders rangiert hast; bestätige nur, was real auf der Anlage steht.'
              : capture === 'record'
                ? 'Erfasse, wie die Fahrzeuge jetzt real stehen. Die Musterlösung wird anschließend aus diesem Zustand neu berechnet.'
                : 'Erfasse den Istzustand. Er wird verbindlich; die reale Anlage wird nicht zurückgesetzt.'
          }
          confirmLabel={
            capture === 'complete'
              ? 'Auftrag erledigt'
              : capture === 'record'
                ? 'Zwischenstand speichern'
                : 'Abbrechen und Istzustand übernehmen'
          }
          {...(capture === 'complete' ? { goal: chosen?.goal ?? offer.goal } : {})}
          busy={busy}
          onCancel={() => setCapture(null)}
          onConfirm={(placements) => {
            const expected = { sessionRevision: session.revision, orderRevision: order.revision };
            if (capture === 'record') {
              void run(async () => {
                await gameRepository.recordState(session.id, session.revision, placements, system);
                setCapture(null);
              }, 'Zwischenstand gespeichert.');
              return;
            }
            void run(
              async () => {
                if (capture === 'complete') {
                  await gameRepository.completeOrder(order.id, expected, placements, system);
                } else {
                  await gameRepository.abortOrder(order.id, expected, placements, system);
                }
                navigate({ name: 'orders' });
              },
              capture === 'complete'
                ? `${orderNumberLabel(order.number)} erledigt.`
                : `${orderNumberLabel(order.number)} abgebrochen.`,
            );
          }}
        />
      ) : (
        <Panel title="Ausführung">
          <p>
            Rangiere jetzt auf der realen Anlage. Zwischenbewegungen sind frei, soweit Lok und
            Eigenschaft sie erlauben; nicht genannte Wagen dürfen bewegt werden.{' '}
            {order.locoId
              ? `Gewählte Lok: ${label(order.locoId)}.`
              : 'Wähle zuerst eine geeignete Lok.'}{' '}
            Bestätige den Auftrag erst, wenn er real ausgeführt ist.
          </p>
          <div className="button-row">
            <Button
              variant="primary"
              icon="check"
              disabled={busy || !order.locoId || !system}
              onClick={() => setCapture('complete')}
            >
              Auftrag ausgeführt
            </Button>
            <Button disabled={busy || !system} onClick={() => setCapture('record')}>
              Zwischenstand erfassen
            </Button>
            <Button variant="ghost" disabled={busy || !system} onClick={() => setCapture('abort')}>
              Auftrag abbrechen
            </Button>
          </div>
        </Panel>
      )}

      <Dialog
        open={discarding}
        title="Auswahl verwerfen?"
        onClose={() => setDiscarding(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDiscarding(false)}>
              Behalten
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setDiscarding(false);
                void run(
                  async () => {
                    await orderRepository.discardOrder(order.id, order.revision);
                    navigate({ name: 'orders' });
                  },
                  `${orderNumberLabel(order.number)} verworfen.`,
                );
              }}
            >
              Verwerfen
            </Button>
          </>
        }
      >
        <p>
          Der Auftrag wird verworfen, der bestätigte Anlagenzustand bleibt unverändert. Hast du
          bereits real rangiert, erfasse die Abweichung später über die Korrektur.
        </p>
      </Dialog>
    </>
  );
}

type Run = (action: () => Promise<unknown>, message?: string) => Promise<void>;

function LocoChoice({
  session,
  order,
  solutions,
  busy,
  run,
}: {
  session: Session;
  order: OrderRecord;
  solutions: Record<string, OrderSolution> | null;
  busy: boolean;
  run: Run;
}) {
  const offer = order.offer;
  const resolved = solutions !== null && solutions !== offer.solutions;
  return (
    <Panel title="Lok wählen">
      <div className="loco-choice" role="radiogroup" aria-label="Lok für diesen Auftrag">
        {session.setup.locomotives.map((entry) => {
          const vehicle = session.vehicles.find((v) => v.id === entry.vehicleId);
          const trait = session.traits.find((t) => t.id === entry.traitId);
          const solution = solutions?.[entry.vehicleId];
          const reason = !solutions
            ? 'Musterlösung wird neu berechnet.'
            : resolved
              ? 'Aus dem aktuellen Zustand mit dieser Lok nicht lösbar.'
              : offer.ineligible.find((i) => i.locoId === entry.vehicleId)?.reason;
          const selected = order.locoId === entry.vehicleId;
          return (
            <button
              key={entry.vehicleId}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!solution || busy}
              className={`loco-choice__item${selected ? ' is-active' : ''}`}
              onClick={() =>
                void run(() =>
                  orderRepository.chooseLoco(order.id, order.revision, entry.vehicleId),
                )
              }
            >
              <VehicleImage image={vehicle?.image ?? null} alt="" className="loco-choice__image" />
              <span className="loco-choice__body">
                <strong>{vehicle ? vehicleLabel(session, vehicle.id) : entry.vehicleId}</strong>
                {trait && <TraitBadge trait={trait} />}
                <span className="small">
                  {solution
                    ? `Geeignet · Musterlösung mit ${plural(solution.moves.length, 'Fahrt', 'Fahrten')}`
                    : `Nicht geeignet: ${reason ?? 'keine Lösung'}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

function TraitPanel({
  session,
  order,
  orders,
  busy,
  run,
}: {
  session: Session;
  order: OrderRecord;
  orders: readonly OrderRecord[];
  busy: boolean;
  run: Run;
}) {
  const locoId = order.locoId ?? '';
  const traitId = session.setup.locomotives.find((entry) => entry.vehicleId === locoId)?.traitId;
  const trait = session.traits.find((entry) => entry.id === traitId);
  const rule = traitId ? traitRule(traitId) : undefined;
  const { state, search, reset } = useVariantSearch();
  const system = findTrackSystem(session.trackSystemId);
  // Der React Compiler memoisiert die Prüfung; sie ist günstig (Netzaufbau ohne Suche).
  const layout = session.layout;
  const notApplicable = (() => {
    const check = traitId ? traitRule(traitId)?.notApplicable : undefined;
    if (!check || !system) return null;
    return check(traitEnvironment(buildNetwork(layout, system), layout.locations));
  })();
  if (!trait || !rule || !traitId) return null;

  const usedHere = order.traitUses.some((use) => use.traitId === traitId);
  const usedInSession = orders.some((entry) =>
    entry.traitUses.some((use) => use.traitId === traitId),
  );
  const used = rule.optionScope === 'session' ? usedInSession : usedHere;
  const option = rule.option;
  const start = (chosen: TraitOption, slot?: number) =>
    search({
      ...contextRequest(session, orders, newSeed()),
      kind: 'variants',
      offer: order.offer,
      locoId,
      traitId,
      option: chosen,
      ...(slot === undefined ? {} : { slot }),
    });
  const adopt = (variant: OrderOffer) =>
    void run(async () => {
      if (!option) return;
      await orderRepository.applyVariant(order.id, order.revision, variant, {
        traitId,
        option,
        locoId,
      });
      reset();
    }, `Eigenschaft „${trait.name}“ eingesetzt.`);

  return (
    <Panel title={`Eigenschaft: ${trait.name}`}>
      <p>
        <TraitBadge trait={trait} /> {trait.originalText}
      </p>
      <p className="small">
        <Tag>Regel-Entwurf</Tag> {rule.digital}
      </p>
      {notApplicable && (
        <Notice tone="warning">
          Nicht anwendbar: {notApplicable} Die Eigenschaft wird übersprungen.
        </Notice>
      )}
      {option && option !== 'repeatOrder' && !notApplicable && (
        <div className="trait-actions">
          {used ? (
            <p className="small muted">
              Bereits eingesetzt{rule.optionScope === 'session' ? ' (einmal je Betriebstag)' : ''}.
            </p>
          ) : option === 'redrawLocation' ? (
            slotLabels(order.offer.params).map((slotLabel, slot) => (
              <Button
                key={slotLabel}
                disabled={busy || state.status === 'running'}
                onClick={() => start(option, slot)}
              >
                {slotLabel} neu ziehen
              </Button>
            ))
          ) : (
            <Button disabled={busy || state.status === 'running'} onClick={() => start(option)}>
              {option === 'replaceOrder' ? 'Auftrag austauschen' : 'Varianten suchen'}
            </Button>
          )}
        </div>
      )}
      {option === 'repeatOrder' && (
        <p className="small muted">
          Plan B steht nach abgeschlossenen Aufträgen in der Auftragsübersicht zur Verfügung.
        </p>
      )}
      {state.status === 'running' && (
        <p aria-live="polite">Varianten werden gelöst und geprüft …</p>
      )}
      {state.status === 'failed' && <Notice tone="warning">{state.message}</Notice>}
      {state.status === 'done' && state.result.status !== 'ok' && (
        <Notice tone="warning">{state.result.message}</Notice>
      )}
      {state.status === 'done' && state.result.status === 'ok' && (
        <ul className="variant-list">
          {state.result.variants.map((variant) => {
            const solution = variant.solutions[locoId];
            return (
              <li key={variant.id} className="variant-list__item">
                <span>
                  {variant.text}{' '}
                  <Badge kind="neutral">{difficultyLabels[variant.difficulty]}</Badge>{' '}
                  {solution && (
                    <span className="small muted">
                      {plural(solution.moves.length, 'Fahrt', 'Fahrten')} mit dieser Lok
                    </span>
                  )}
                </span>
                <Button
                  size="small"
                  variant="primary"
                  disabled={busy}
                  onClick={() => adopt(variant)}
                >
                  Übernehmen
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function SampleSolution({
  session,
  order,
  solution,
  run,
}: {
  session: Session;
  order: OrderRecord;
  solution: OrderSolution | undefined;
  run: Run;
}) {
  const system = findTrackSystem(session.trackSystemId);
  const steps = useMemo(() => {
    if (!system || !solution) return [];
    const network = buildNetwork(session.layout, system);
    const model = createModel(network, session.vehicles);
    const start = stateFromPlacements(model, session.placements);
    return describeSolution(session.layout, model, start, solution.moves, (id) =>
      vehicleLabel(session, id),
    );
  }, [system, solution, session]);
  const shown = Math.min(order.revealedSteps, steps.length);
  const reveal = (count: number) =>
    void run(() => orderRepository.revealSteps(order.id, order.revision, count));

  return (
    <Panel title="Musterlösung (optional)">
      {!solution ? (
        <p className="muted">Wähle zuerst eine Lok; die Musterlösung gilt für die gewählte Lok.</p>
      ) : (
        <>
          <p className="small muted">
            {plural(steps.length, 'Fahrt', 'Fahrten')}
            {solution.optimal ? ', kürzeste im Modell' : ''}. Die Lösung ist eine Möglichkeit; jeder
            andere zulässige Weg ist ebenso richtig.
          </p>
          {shown > 0 && (
            <ol className="solution-steps">
              {steps.slice(0, shown).map((step) => (
                <li key={step.number}>{step.text}</li>
              ))}
            </ol>
          )}
          <div className="button-row">
            {shown < steps.length && (
              <Button onClick={() => reveal(shown + 1)}>
                {shown === 0 ? 'Ersten Schritt zeigen' : 'Nächsten Schritt zeigen'}
              </Button>
            )}
            {shown < steps.length && (
              <Button variant="ghost" onClick={() => reveal(steps.length)}>
                Alle zeigen
              </Button>
            )}
            {shown > 0 && (
              <Button variant="ghost" onClick={() => reveal(0)}>
                Verbergen
              </Button>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

/** Vorbelegung beim Abschluss: Endzustand der Musterlösung, sonst der aktuelle Zustand. */
function expectedEnd(
  session: Session,
  system: NonNullable<ReturnType<typeof findTrackSystem>>,
  solution: OrderSolution | undefined,
) {
  if (!solution) return session.placements;
  const model = createModel(buildNetwork(session.layout, system), session.vehicles);
  const end = solutionEndState(
    model,
    stateFromPlacements(model, session.placements),
    solution.moves,
  );
  return end ? placementsFromState(model, end) : session.placements;
}

/** Nach einem Zwischenstand: Auftrag mit unverändertem Ziel aus dem neuen Zustand neu lösen. */
function Recompute({
  session,
  order,
  orders,
}: {
  session: Session;
  order: OrderRecord;
  orders: readonly OrderRecord[];
}) {
  const { state, run } = useReevaluation();
  const requestId = `${order.id}-r${session.stateRevision}`;
  useEffect(() => {
    run({
      ...contextRequest(session, orders, newSeed()),
      kind: 'reevaluate',
      offer: order.offer,
      id: requestId,
    });
    // Nur je Zustandsrevision einmal rechnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);
  const result = state.status === 'done' && state.requestId === requestId ? state.result : null;
  useEffect(() => {
    if (result?.status !== 'solved') return;
    gameRepository
      .storeSolutions(
        order.id,
        { sessionRevision: session.revision, orderRevision: order.revision },
        session.stateRevision,
        result.offer.solutions,
      )
      .catch(notifyError);
  }, [result, order.id, order.revision, session.revision, session.stateRevision]);

  if (state.status === 'failed') return <Notice tone="warning">{state.message}</Notice>;
  if (!result || result.status === 'solved') {
    return (
      <Notice title="Zustand geändert">
        <span aria-live="polite">
          Die Musterlösung wird aus dem erfassten Zustand neu berechnet …
        </span>
      </Notice>
    );
  }
  if (result.status === 'satisfied') {
    return (
      <Notice tone="success" title="Ziel bereits erreicht">
        Der erfasste Zustand erfüllt den Auftrag. Bestätige die Ausführung.
      </Notice>
    );
  }
  return (
    <Notice tone="warning" title="Keine geprüfte Lösung aus diesem Zustand">
      {result.message} Korrigiere den Zustand oder brich den Auftrag ab.
    </Notice>
  );
}
