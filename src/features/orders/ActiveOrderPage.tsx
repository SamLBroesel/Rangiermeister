// Gewählter Auftrag: Lok wählen (mit Begründung für ungeeignete Loks), positive Eigenschaft der
// Lok einsetzen (jede Variante neu gelöst und geprüft) und optional die Lösungshilfe (Musterlösung) schrittweise
// aufdecken. Nach dem realen Rangieren erfasst der Spieler den Istzustand: Abschluss (Ziel muss
// erfüllt sein), Zwischenstand (Lösungen werden neu berechnet) oder Abbruch. Die erfasste
// Aufstellung ist das reale Bild der Anlage: Der Abschluss prüft sie nur und ändert sie nie.
import { useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import { newSeed, seedFrom } from '../../domain/random';
import {
  checkCapturedState,
  placementsFromState,
  solutionEndState,
  unmetGoal,
} from '../../domain/session/gameState';
import {
  currentSolutions,
  orderNumberLabel,
  type OrderRecord,
} from '../../domain/session/orderRecord';
import { traitText, type Placement, type Session } from '../../domain/session/session';
import { describeSolution } from '../../domain/shunting/describe';
import { buildNetwork } from '../../domain/shunting/network';
import {
  orderFamilyLabels,
  type OrderOffer,
  type OrderParams,
  type OrderSolution,
} from '../../domain/shunting/order';
import { createModel, stateFromPlacements } from '../../domain/shunting/state';
import {
  namedWagons,
  traitRule,
  usageLimits,
  type TraitOption,
} from '../../domain/traits/traitRules';
import type { LayoutContent } from '../../domain/track/layout';
import { plural } from '../../domain/text';
import { locationSlots, slotLabels } from '../../generator/variants';
import { findTrackSystem } from '../../library/trackSystems';
import {
  gameRepository,
  orderRepository,
  sessionRepository,
  useLiveQuery,
} from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Button, Dialog, EmptyState, Notice, Panel } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';
import { TraitBadge } from '../session/SetupView';
import { EventNotices } from '../session/EventsPanel';
import { StateEditor } from '../session/StateEditor';
import { LocationTile, LocoCard, OrderCard, TraitUseButton } from './OrderCard';
import {
  completedLocoIds,
  contextRequest,
  sessionEventRules,
  traitUsedUp,
  vehicleLabel,
} from './orderRequest';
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
  const [capture, setCapture] = useState<'record' | 'abort'>('record');
  // Was gerade in der Erfassung steht (auch ungespeichert); Prüfgrundlage für „Auftrag ausgeführt“.
  const captured = useRef<Placement[] | null>(null);
  // Ausdrücklich übernommener Endzustand der Musterlösung (nur Vorschlag in der Erfassung).
  const [prefill, setPrefill] = useState<{
    placements: Placement[];
    stateRevision: number;
    version: number;
  } | null>(null);
  const [completion, setCompletion] = useState<{ title: string; text: string } | null>(null);
  const [activeTrait, setActiveTrait] = useState<ActiveTrait | null>(null);
  const offer = order.offer;
  const system = findTrackSystem(session.trackSystemId);
  const solutions = currentSolutions(order, session.stateRevision);
  const chosen = order.locoId && solutions ? solutions[order.locoId] : undefined;
  const label = (id: string) => vehicleLabel(session, id);
  const chosenEntry = session.setup.locomotives.find((entry) => entry.vehicleId === order.locoId);
  const chosenTrait = session.traits.find((t) => t.id === chosenEntry?.traitId);
  const traitAction = order.locoId ? traitActionFor(session, order, orders, order.locoId) : null;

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

  const complete = () => {
    if (!system || !order.locoId) return;
    const placements = captured.current ?? session.placements;
    const model = createModel(buildNetwork(session.layout, system), session.vehicles);
    const problems = checkCapturedState(session.layout, model, placements, label);
    if (problems.length > 0) {
      setCompletion({
        title: 'Auftrag nicht abgeschlossen: Zustand so nicht möglich',
        text: problems.join(' '),
      });
      return;
    }
    const unmet = unmetGoal(
      session.layout,
      model,
      stateFromPlacements(model, placements),
      chosen?.goal ?? offer.goal,
      label,
    );
    if (unmet.length > 0) {
      setCompletion({
        title: 'Auftrag nicht abgeschlossen: Ziel nicht erfüllt',
        text: unmet.join(' '),
      });
      return;
    }
    setCompletion(null);
    const expected = { sessionRevision: session.revision, orderRevision: order.revision };
    void run(
      async () => {
        await gameRepository.completeOrder(order.id, expected, placements, system);
        // Szenario: weiter zum nächsten Schritt bzw. Abschluss. Sonst zurück zur Betriebstagsseite
        // mit der Anlage; neue Aufträge erst auf ausdrücklichen Wunsch (18.12.2026).
        navigate({ name: session.scenario ? 'orders' : 'session' });
      },
      `${orderNumberLabel(order.number)} erledigt.`,
    );
  };
  const editorStart =
    capture === 'record' && prefill?.stateRevision === session.stateRevision
      ? prefill.placements
      : session.placements;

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
        {order.locoId && (
          <div className="loco-slot">
            <div className="pick is-selected">
              <LocoCard
                vehicle={session.vehicles.find((v) => v.id === order.locoId)}
                trait={session.traits.find((t) => t.id === chosenEntry?.traitId)}
                name={label(order.locoId)}
                {...(sessionEventRules(session, orders).suspendedTraitLocoIds.includes(order.locoId)
                  ? { suspendedBy: 'Frisch gewartet' }
                  : {})}
                traitUsed={!!chosenEntry && traitUsedUp(chosenEntry.traitId, orders, order)}
                traitAction={
                  traitAction &&
                  chosenTrait && (
                    <TraitUseButton
                      traitName={chosenTrait.name}
                      locoName={label(order.locoId)}
                      disabled={busy || activeTrait !== null}
                      onClick={() => setActiveTrait(traitAction)}
                    />
                  )
                }
              />
            </div>
          </div>
        )}
        <div className="pick is-selected">
          <OrderCard
            offer={offer}
            number={order.number}
            kind="Auftrag"
            content={session.layout}
            vehicles={session.vehicles}
          />
        </div>
      </div>

      {!solutions && <Recompute session={session} order={order} orders={orders} />}
      {!order.locoId && (
        <LocoChoice
          session={session}
          order={order}
          orders={orders}
          solutions={solutions}
          busy={busy}
          run={run}
          onTrait={setActiveTrait}
        />
      )}
      {activeTrait && (
        <TraitPanel
          key={`${activeTrait.traitId}-${order.revision}`}
          session={session}
          order={order}
          orders={orders}
          active={activeTrait}
          busy={busy}
          run={run}
          onClose={() => setActiveTrait(null)}
        />
      )}

      <Panel title="Ausführung">
        <p>
          Rangiere jetzt auf der realen Anlage. Zwischenbewegungen sind frei, soweit Lok und
          Eigenschaft sie erlauben; nicht genannte Wagen dürfen bewegt werden. Erfasse unten, wie
          die Fahrzeuge real stehen, und melde dann den Auftrag als ausgeführt. Geprüft wird nur, ob
          das Ziel erfüllt ist; die erfasste Aufstellung bleibt, wie sie ist.
          {!order.locoId && ' Wähle zuerst eine geeignete Lok.'}
        </p>
        {completion && (
          <Notice tone="warning" title={completion.title}>
            {completion.text}
          </Notice>
        )}
        <div className="button-row">
          <Button
            variant="primary"
            icon="check"
            disabled={busy || !order.locoId || !system}
            onClick={complete}
          >
            Auftrag ausgeführt
          </Button>
          <Button
            variant="ghost"
            disabled={busy || !system || capture === 'abort'}
            onClick={() => setCapture('abort')}
          >
            Auftrag abbrechen
          </Button>
        </div>
      </Panel>

      {system && (
        <StateEditor
          key={`${capture}-${session.stateRevision}-${prefill?.version ?? 0}`}
          session={session}
          system={system}
          initial={editorStart}
          placementsRef={captured}
          title={capture === 'record' ? 'Aufstellung erfassen' : 'Auftrag abbrechen'}
          intro={
            capture === 'record'
              ? 'Erfasse, wie die Fahrzeuge real stehen. „Auftrag ausgeführt“ prüft genau diese Aufstellung. Zwischendurch dürfen Fahrzeuge auch auf Rangierpositionen stehen (weichenfreie Gleise ohne Standort); ein gespeicherter Zwischenstand lässt die Musterlösung neu berechnen.'
              : 'Erfasse den Istzustand. Er wird verbindlich; die reale Anlage wird nicht zurückgesetzt.'
          }
          confirmLabel={
            capture === 'record' ? 'Zwischenstand speichern' : 'Abbrechen und Istzustand übernehmen'
          }
          allowShunting={capture === 'record'}
          busy={busy}
          {...(capture === 'record' ? {} : { onCancel: () => setCapture('record') })}
          onConfirm={(placements) => {
            const expected = { sessionRevision: session.revision, orderRevision: order.revision };
            if (capture === 'record') {
              void run(async () => {
                await gameRepository.recordState(session.id, session.revision, placements, system);
              }, 'Zwischenstand gespeichert.');
              return;
            }
            void run(
              async () => {
                await gameRepository.abortOrder(order.id, expected, placements, system);
                navigate({ name: 'orders' });
              },
              `${orderNumberLabel(order.number)} abgebrochen.`,
            );
          }}
        />
      )}

      <SampleSolution
        session={session}
        order={order}
        solution={chosen}
        run={run}
        onTakeEnd={
          system && chosen
            ? () => {
                setCapture('record');
                setCompletion(null);
                setPrefill((old) => ({
                  placements: expectedEnd(session, system, chosen),
                  stateRevision: session.stateRevision,
                  version: (old?.version ?? 0) + 1,
                }));
              }
            : undefined
        }
      />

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

interface ActiveTrait {
  locoId: string;
  traitId: string;
  option: TraitOption;
}

/** Ergebnis wird sofort übernommen (Neu losen, Tauschen): die Wahl ist der Knopfdruck selbst. */
const autoAdopt: ReadonlySet<TraitOption> = new Set([
  'flexibleCoupling',
  'redrawLocation',
  'swapSourceTarget',
  'replaceOrder',
  'freeTrainOrder',
  'freeOrder',
]);

/** Kann die Lok ihre positive Eigenschaft bei diesem Auftrag jetzt einsetzen? */
function traitActionFor(
  session: Session,
  order: OrderRecord,
  orders: readonly OrderRecord[],
  locoId: string,
): ActiveTrait | null {
  const traitId = session.setup.locomotives.find((entry) => entry.vehicleId === locoId)?.traitId;
  const rule = traitId ? traitRule(traitId) : undefined;
  if (!traitId || !rule?.option || rule.optionPage !== 'order') return null;
  if (rule.optionApplies && !rule.optionApplies(order.offer.params)) return null;
  const locked = order.traitUses.length > 0 ? order.locoId : null;
  if (locked && locked !== locoId) return null;
  const used =
    rule.optionScope === 'session'
      ? orders.some((entry) => entry.traitUses.some((use) => use.traitId === traitId))
      : order.traitUses.some((use) => use.traitId === traitId);
  return used ? null : { locoId, traitId, option: rule.option };
}

function LocoChoice({
  session,
  order,
  orders,
  solutions,
  busy,
  run,
  onTrait,
}: {
  session: Session;
  order: OrderRecord;
  orders: readonly OrderRecord[];
  solutions: Record<string, OrderSolution> | null;
  busy: boolean;
  run: Run;
  onTrait: (action: ActiveTrait) => void;
}) {
  const offer = order.offer;
  const resolved = solutions !== null && solutions !== offer.solutions;
  const locked = order.traitUses.length > 0 ? order.locoId : null;
  const limits = usageLimits(session.setup.locomotives, completedLocoIds(orders));
  return (
    <Panel title="Lok wählen">
      <div className="loco-choice" role="radiogroup" aria-label="Lok für diesen Auftrag">
        {session.setup.locomotives.map((entry) => {
          const vehicle = session.vehicles.find((v) => v.id === entry.vehicleId);
          const trait = session.traits.find((t) => t.id === entry.traitId);
          const solution = solutions?.[entry.vehicleId];
          const fixedElsewhere = locked !== null && locked !== entry.vehicleId;
          const limit = limits.get(entry.vehicleId);
          const reason = fixedElsewhere
            ? 'Die Lok steht durch eine eingesetzte Eigenschaft fest.'
            : !solutions
              ? 'Musterlösung wird neu berechnet.'
              : resolved
                ? 'Aus dem aktuellen Zustand mit dieser Lok nicht lösbar.'
                : offer.ineligible.find((i) => i.locoId === entry.vehicleId)?.reason;
          const selected = order.locoId === entry.vehicleId;
          const action = traitActionFor(session, order, orders, entry.vehicleId);
          // Die Eigenschaft wirkt gerade, wenn sie die Lok sperrt (oder nur als Hinweis lockert).
          const traitActive = !!limit || (!solution && !fixedElsewhere && !!reason);
          const name = vehicle ? vehicleLabel(session, vehicle.id) : entry.vehicleId;
          return (
            <div key={entry.vehicleId} className="loco-choice__entry">
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!solution || busy || fixedElsewhere}
                className={`loco-choice__item${selected ? ' is-active' : ''}${
                  traitActive ? ' has-trait-effect' : ''
                }`}
                onClick={() =>
                  void run(() =>
                    orderRepository.chooseLoco(order.id, order.revision, entry.vehicleId),
                  )
                }
              >
                <VehicleImage
                  image={vehicle?.image ?? null}
                  alt=""
                  className="loco-choice__image"
                />
                <span className="loco-choice__body">
                  <strong>{name}</strong>
                  {trait &&
                    (traitActive ? (
                      <span className="loco-choice__effect">
                        <TraitBadge trait={trait} />
                        <span className="small">wirkt gerade</span>
                      </span>
                    ) : (
                      <TraitBadge trait={trait} />
                    ))}
                  <span className="small">
                    {solution && !fixedElsewhere
                      ? `Geeignet · Musterlösung mit ${plural(solution.moves.length, 'Fahrt', 'Fahrten')}`
                      : `Nicht geeignet: ${reason ?? 'keine Lösung'}`}
                  </span>
                  {limit?.lifted && (
                    <span className="small loco-choice__warning">
                      {limit.reason} Keine andere Lok ist einsetzbar, daher trotzdem erlaubt.
                    </span>
                  )}
                </span>
              </button>
              {action && trait && (
                <span className="loco-choice__trait">
                  <TraitUseButton
                    traitName={trait.name}
                    locoName={name}
                    disabled={busy}
                    onClick={() => onTrait(action)}
                  />
                </span>
              )}
            </div>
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
  active,
  busy,
  run,
  onClose,
}: {
  session: Session;
  order: OrderRecord;
  orders: readonly OrderRecord[];
  active: ActiveTrait;
  busy: boolean;
  run: Run;
  onClose: () => void;
}) {
  const { locoId, traitId, option } = active;
  const trait = session.traits.find((entry) => entry.id === traitId);
  const rule = traitRule(traitId);
  const { state, search, reset } = useVariantSearch();
  const [picked, setPicked] = useState<number[]>([]);
  const adopted = useRef<string | null>(null);
  const params = order.offer.params;
  const name = vehicleLabel(session, locoId);

  const start = (slot?: number) => {
    adopted.current = null;
    search({
      // Meisterdisponent: fester Seed je Auftrag und Zustand, erneutes Ziehen ergibt dasselbe.
      ...contextRequest(
        session,
        orders,
        option === 'extraLocationChoice'
          ? seedFrom(`${order.id}-${traitId}-${session.stateRevision}`)
          : newSeed(),
      ),
      kind: 'variants',
      offer: order.offer,
      locoId,
      traitId,
      option,
      ...(slot === undefined ? {} : { slot }),
    });
  };
  const adopt = (variant: OrderOffer) =>
    void run(
      async () => {
        await orderRepository.applyVariant(order.id, order.revision, variant, {
          traitId,
          option,
          locoId,
        });
        reset();
        onClose();
      },
      `Eigenschaft „${trait?.name ?? traitId}“ eingesetzt.`,
    );

  const result = state.status === 'done' ? state.result : null;
  const first = result?.status === 'ok' ? result.variants[0] : undefined;
  useEffect(() => {
    if (!first || !autoAdopt.has(option) || adopted.current === first.id) return;
    adopted.current = first.id;
    adopt(first);
    // Nur bei neuem Ergebnis übernehmen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, option]);

  const named = namedWagons(params);
  const slots = locationSlots(params);
  const labels = slotLabels(params);
  // Ohne Wahl (ein Wagen, ein Standort oder Optionen ohne Auswahl) startet das Einsetzen sofort.
  const choices =
    option === 'flexibleCoupling' ? named.length : option === 'redrawLocation' ? labels.length : 1;
  const direct = choices <= 1;
  const started = useRef(false);
  useEffect(() => {
    if (!direct || started.current) return;
    started.current = true;
    start(option === 'flexibleCoupling' || option === 'redrawLocation' ? 0 : undefined);
    // Nur beim Öffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!trait || !rule) return null;
  const running = state.status === 'running';

  return (
    <Dialog
      open
      title={`Eigenschaft einsetzen: ${trait.name}`}
      onClose={onClose}
      footer={
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          Abbrechen
        </Button>
      }
    >
      <p>
        <TraitBadge trait={trait} /> {traitText(trait)}
      </p>
      <p className="small muted">
        {name} wird damit für diesen Auftrag fest gewählt. Die Variante entsteht aus dem zuletzt
        erfassten Zustand der Anlage (Revision {session.stateRevision}); wurde schon rangiert,
        vorher den Zwischenstand erfassen.
      </p>
      {!direct && (
        <div className="trait-actions">
          {option === 'flexibleCoupling'
            ? named.map((wagonId, slot) => (
                <Button key={wagonId} disabled={busy || running} onClick={() => start(slot)}>
                  Statt {vehicleLabel(session, wagonId)} neu losen
                </Button>
              ))
            : labels.map((slotLabel, slot) => (
                <Button key={slotLabel} disabled={busy || running} onClick={() => start(slot)}>
                  {slotLabel} neu ziehen
                </Button>
              ))}
        </div>
      )}
      {running && <p aria-live="polite">Varianten werden gelöst und geprüft …</p>}
      {state.status === 'failed' && <Notice tone="warning">{state.message}</Notice>}
      {result && result.status !== 'ok' && (
        <Notice tone="warning">{result.message} Die Eigenschaft bleibt unverbraucht.</Notice>
      )}
      {result?.status === 'ok' && option === 'assignLocations' && (
        <ul className="variant-list">
          {result.variants.map((variant) => (
            <li key={variant.id} className="variant-list__item">
              <LocationRow content={session.layout} params={variant.params} />
              <Button size="small" variant="primary" disabled={busy} onClick={() => adopt(variant)}>
                Übernehmen
              </Button>
            </li>
          ))}
        </ul>
      )}
      {result?.status === 'ok' && option === 'extraLocationChoice' && (
        <ExtraLocationChoice
          content={session.layout}
          slots={slots}
          labels={labels}
          alternatives={result.alternatives ?? []}
          variants={result.variants}
          picked={picked}
          onPick={setPicked}
          busy={busy}
          onAdopt={adopt}
        />
      )}
    </Dialog>
  );
}

/** Standorte einer Variante in Rollenreihenfolge (Start → Ziel). */
function LocationRow({ content, params }: { content: LayoutContent; params: OrderParams }) {
  const slots = locationSlots(params);
  const labels = slotLabels(params);
  return (
    <span className="variant-locations">
      {slots.map((id, index) => (
        <span key={`${id}-${index}`} className="variant-locations__slot">
          <span className="small muted">{labels[index]}</span>
          <LocationTile content={content} id={id} />
        </span>
      ))}
    </span>
  );
}

/** Meisterdisponent: je Standort zwei Kacheln; unlösbare Kombinationen sind gesperrt. */
function ExtraLocationChoice({
  content,
  slots,
  labels,
  alternatives,
  variants,
  picked,
  onPick,
  busy,
  onAdopt,
}: {
  content: LayoutContent;
  slots: readonly string[];
  labels: readonly string[];
  alternatives: readonly (string | null)[];
  variants: readonly OrderOffer[];
  picked: readonly number[];
  onPick: (picked: number[]) => void;
  busy: boolean;
  onAdopt: (variant: OrderOffer) => void;
}) {
  const choice = slots.map((original, index) =>
    picked[index] === 1 ? (alternatives[index] ?? original) : original,
  );
  const unchanged = choice.every((id, index) => id === slots[index]);
  const variant = variants.find(
    (entry) => locationSlots(entry.params).join('|') === choice.join('|'),
  );
  const solvableWith = (index: number, id: string) =>
    variants.some((entry) => locationSlots(entry.params)[index] === id) || id === slots[index];
  return (
    <div className="stack">
      {slots.map((original, index) => {
        const options = [original, alternatives[index]].filter((id): id is string => !!id);
        return (
          <fieldset key={`${original}-${index}`} className="location-choice">
            <legend className="small">{labels[index]}</legend>
            {options.map((id, option) => (
              <button
                key={id}
                type="button"
                aria-pressed={(picked[index] ?? 0) === option}
                disabled={busy || !solvableWith(index, id)}
                className={`location-choice__option${(picked[index] ?? 0) === option ? ' is-selected' : ''}`}
                onClick={() => {
                  const next = slots.map((_, i) => picked[i] ?? 0);
                  next[index] = option;
                  onPick(next);
                }}
              >
                <LocationTile content={content} id={id} />
                <span className="small muted">{option === 0 ? 'bisher' : 'gezogen'}</span>
              </button>
            ))}
          </fieldset>
        );
      })}
      {unchanged ? (
        <p className="small muted">Mit den bisherigen Standorten bleibt der Auftrag unverändert.</p>
      ) : variant ? (
        <Button variant="primary" disabled={busy} onClick={() => onAdopt(variant)}>
          Diese Standorte übernehmen
        </Button>
      ) : (
        <Notice tone="warning">Diese Kombination ist mit der Lok nicht lösbar.</Notice>
      )}
    </div>
  );
}

function SampleSolution({
  session,
  order,
  solution,
  run,
  onTakeEnd,
}: {
  session: Session;
  order: OrderRecord;
  solution: OrderSolution | undefined;
  run: Run;
  /** Endzustand der Musterlösung als Vorschlag in die Erfassung übernehmen (nichts gespeichert). */
  onTakeEnd: (() => void) | undefined;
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
    <Panel title="Lösungshilfe">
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
            {onTakeEnd && (
              <Button variant="ghost" onClick={onTakeEnd}>
                Endzustand in die Erfassung übernehmen
              </Button>
            )}
          </div>
          {onTakeEnd && (
            <p className="small muted">
              Nur falls genau wie in der Musterlösung rangiert wurde: Die Erfassung wird damit
              vorbelegt, gespeichert oder geprüft wird erst mit „Auftrag ausgeführt“.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

/** Endzustand der Musterlösung (auf Wunsch als Vorschlag in die Erfassung), sonst der aktuelle Zustand. */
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
