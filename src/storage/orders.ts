// Gewählte Aufträge: Auswahl (übrige Angebote verfallen), Lokwahl, Varianten aus positiven
// Eigenschaften, Anzeige der Musterlösung, Verwerfen. Änderungen mit Historie in einer
// Transaktion; Revisionen werden geprüft. Je Betriebstag höchstens ein offener Auftrag.
import { createId, newMeta, systemClock, touch, type Clock } from '../domain/entity';
import { currentPlayer, sessionEndStatus } from '../domain/session/gameState';
import {
  currentSolutions,
  orderNumberLabel,
  orderSchemaVersion,
  type OrderRecord,
  type TraitUse,
} from '../domain/session/orderRecord';
import type { HistoryAction, Session } from '../domain/session/session';
import { isShuntingPositionId } from '../domain/shunting/network';
import type { OrderOffer } from '../domain/shunting/order';
import { traitRule, type TraitOption } from '../domain/traits/traitRules';
import type { RangiermeisterDatabase } from './db';
import { ConcurrentEditError, NotFoundError } from './repository';
import { SessionError } from './sessions';

const byNumber = (a: OrderRecord, b: OrderRecord) => a.number - b.number;

export class OrderRepository {
  constructor(
    readonly db: RangiermeisterDatabase,
    private readonly clock: Clock = systemClock,
  ) {}

  async listOrders(sessionId: string): Promise<OrderRecord[]> {
    const all = await this.db.orders.where('sessionId').equals(sessionId).toArray();
    return all.filter((order) => !order.deleted).sort(byNumber);
  }

  async currentOrder(sessionId: string): Promise<OrderRecord | undefined> {
    return (await this.listOrders(sessionId)).find((order) => order.status === 'selected');
  }

  async getOrder(id: string): Promise<OrderRecord | undefined> {
    const order = await this.db.orders.get(id);
    return order && !order.deleted ? order : undefined;
  }

  /** Lok je abgeschlossenem Auftrag in zeitlicher Reihenfolge (Einsatzgrenzen). */
  async completedLocoIds(sessionId: string): Promise<string[]> {
    return (await this.listOrders(sessionId))
      .filter((order) => order.status === 'completed' && order.locoId)
      .map((order) => order.locoId ?? '');
  }

  /** Ein Angebot übernehmen; es muss aus dem aktuell bestätigten Zustand stammen. */
  async selectOrder(
    sessionId: string,
    offer: OrderOffer,
    planB?: { traitId: string; locoId: string },
    options: { scenarioStep?: number; locoId?: string } = {},
  ): Promise<OrderRecord> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history],
      async () => {
        const session = await this.activeSession(sessionId);
        if (offer.sourceRevision !== session.stateRevision) {
          throw new SessionError(
            'Das Angebot stammt aus einem älteren Anlagenzustand. Bitte neue Angebote erzeugen.',
          );
        }
        const orders = await this.listOrders(sessionId);
        if (orders.some((order) => order.status === 'selected')) {
          throw new SessionError('Es ist bereits ein Auftrag gewählt.');
        }
        const now = this.clock();
        const completed = orders.filter((order) => order.status === 'completed').length;
        if (sessionEndStatus(session, completed, Date.parse(now)).reached) {
          throw new SessionError(
            'Das Spielende ist erreicht; es werden keine neuen Aufträge gewählt.',
          );
        }
        if ((session.events ?? []).some((event) => event.status === 'proposed')) {
          throw new SessionError(
            'Bitte zuerst das vorgeschlagene Ereignis bestätigen oder überspringen.',
          );
        }
        const scenario = session.scenario;
        if (scenario) {
          const step = scenario.steps[scenario.progress];
          if (
            planB ||
            options.scenarioStep !== scenario.progress ||
            !step ||
            JSON.stringify(step.offer.goal) !== JSON.stringify(offer.goal)
          ) {
            throw new SessionError('Im Szenario ist nur der nächste Szenarioauftrag wählbar.');
          }
        } else if (options.scenarioStep !== undefined) {
          throw new SessionError('Dieser Betriebstag ist kein Szenario.');
        }
        const player = currentPlayer(session.mode, session.players, completed);
        let traitUses: TraitUse[] = [];
        let locoId = offer.eligibleLocoIds.length === 1 ? (offer.eligibleLocoIds[0] ?? null) : null;
        if (planB) {
          // Eigenschaft auf der Angebotsseite: Plan B (erledigten Auftrag wiederholen) oder
          // Gelungene Planung (neu gezogene Angebote); die Lok steht danach fest.
          const owner = session.setup.locomotives.find((entry) => entry.vehicleId === planB.locoId);
          const option = traitRule(planB.traitId)?.option;
          if (
            owner?.traitId !== planB.traitId ||
            (option !== 'repeatOrder' && option !== 'redrawOffers')
          ) {
            throw new SessionError('Die Eigenschaft gehört nicht zu dieser Lok.');
          }
          if (
            orders.some((order) => order.traitUses.some((use) => use.traitId === planB.traitId))
          ) {
            throw new SessionError(
              'Die Eigenschaft wurde in diesem Betriebstag bereits eingesetzt.',
            );
          }
          let fromOfferId = offer.id;
          if (option === 'repeatOrder') {
            const source = orders.find(
              (order) => order.offer.id === offer.derivedFrom?.fromOfferId,
            );
            if (source?.status !== 'completed') {
              throw new SessionError('Plan B wiederholt nur einen erledigten Auftrag.');
            }
            fromOfferId = source.offer.id;
          }
          if (!offer.eligibleLocoIds.includes(planB.locoId)) {
            throw new SessionError('Der Auftrag ist mit dieser Lok nicht lösbar.');
          }
          locoId = planB.locoId;
          traitUses = [{ traitId: planB.traitId, option, locoId, fromOfferId, at: now }];
        }
        if (options.locoId) {
          // Lok direkt bei der Übernahme gewählt (Angebotsseite: Auftrag und Lok zusammen).
          if (!offer.eligibleLocoIds.includes(options.locoId)) {
            throw new SessionError('Diese Lok ist für den Auftrag nicht geeignet.');
          }
          if (planB && planB.locoId !== options.locoId) {
            throw new SessionError('Die Lok steht durch die eingesetzte Eigenschaft fest.');
          }
          locoId = options.locoId;
        }
        const record: OrderRecord = {
          ...newMeta(orderSchemaVersion, this.clock),
          sessionId,
          number: orders.length + 1,
          status: 'selected',
          offer: structuredClone(offer),
          originalOffer: structuredClone(offer),
          locoId,
          traitUses,
          ...(player ? { playerName: player } : {}),
          ...(scenario ? { scenarioStep: scenario.progress } : {}),
          revealedSteps: 0,
          selectedAt: now,
          closedAt: null,
        };
        await this.db.orders.add(record);
        await this.addHistory(
          session,
          'orderSelected',
          `${orderNumberLabel(record.number)} gewählt${planB ? ` (${session.traits.find((t) => t.id === planB.traitId)?.name ?? 'Eigenschaft'})` : ''}: ${offer.text}`,
        );
        return record;
      },
    );
  }

  async chooseLoco(
    orderId: string,
    expectedRevision: number,
    locoId: string,
  ): Promise<OrderRecord> {
    return this.change(orderId, expectedRevision, async (order, session) => {
      const solutions = currentSolutions(order, session.stateRevision) ?? order.offer.solutions;
      if (!solutions[locoId]) {
        throw new SessionError('Diese Lok ist für den Auftrag nicht geeignet.');
      }
      if (order.traitUses.length > 0 && order.locoId && order.locoId !== locoId) {
        throw new SessionError('Die Lok steht durch die eingesetzte Eigenschaft fest.');
      }
      return { ...order, locoId };
    });
  }

  /** Variante aus einer positiven Eigenschaft der gewählten Lok übernehmen. */
  async applyVariant(
    orderId: string,
    expectedRevision: number,
    variant: OrderOffer,
    use: { traitId: string; option: TraitOption; locoId: string },
  ): Promise<OrderRecord> {
    return this.change(
      orderId,
      expectedRevision,
      async (order, session) => {
        const rule = traitRule(use.traitId);
        const owner = session.setup.locomotives.find((entry) => entry.vehicleId === use.locoId);
        if (!rule || rule.option !== use.option || owner?.traitId !== use.traitId) {
          throw new SessionError('Diese Eigenschaft gehört nicht zur gewählten Lok.');
        }
        if (variant.derivedFrom?.fromOfferId !== order.offer.id) {
          throw new SessionError('Die Variante gehört nicht zu diesem Auftrag.');
        }
        if (variant.sourceRevision !== session.stateRevision) {
          throw new SessionError('Die Variante stammt aus einem älteren Anlagenzustand.');
        }
        if (!variant.eligibleLocoIds.includes(use.locoId)) {
          throw new SessionError('Die Variante ist mit dieser Lok nicht lösbar.');
        }
        if (order.traitUses.some((entry) => entry.traitId === use.traitId)) {
          throw new SessionError('Die Eigenschaft wurde für diesen Auftrag bereits eingesetzt.');
        }
        if (order.traitUses.some((entry) => entry.locoId !== use.locoId)) {
          throw new SessionError('Die Lok steht durch eine eingesetzte Eigenschaft bereits fest.');
        }
        if (rule.optionScope === 'session') {
          const used = (await this.listOrders(order.sessionId)).some((entry) =>
            entry.traitUses.some((u) => u.traitId === use.traitId),
          );
          if (used)
            throw new SessionError(
              'Die Eigenschaft wurde in diesem Betriebstag bereits eingesetzt.',
            );
        }
        const traitUse: TraitUse = { ...use, fromOfferId: order.offer.id, at: this.clock() };
        // Neu berechnete Lösungen gehörten zur alten Instanz; die Variante bringt eigene mit.
        const { resolved: _stale, ...rest } = order;
        void _stale;
        return {
          ...rest,
          offer: structuredClone(variant),
          locoId: use.locoId,
          revealedSteps: 0,
          traitUses: [...order.traitUses, traitUse],
        };
      },
      (order, session) => {
        const name = session.traits.find((trait) => trait.id === use.traitId)?.name ?? use.traitId;
        return {
          action: 'traitUsed',
          summary: `Eigenschaft „${name}“ eingesetzt: ${order.offer.text}`,
        };
      },
    );
  }

  async revealSteps(
    orderId: string,
    expectedRevision: number,
    steps: number,
  ): Promise<OrderRecord> {
    return this.change(orderId, expectedRevision, async (order) => ({
      ...order,
      revealedSteps: Math.max(0, Math.round(steps)),
    }));
  }

  /** Auswahl verwerfen, solange real noch nichts bestätigt ist; der Zustand bleibt unverändert. */
  async discardOrder(orderId: string, expectedRevision: number): Promise<OrderRecord> {
    return this.change(
      orderId,
      expectedRevision,
      async (order, session, now) => {
        // Zwischen Aufträgen stehen alle Fahrzeuge in Standorten (Rangierpositionen nur zwischendurch).
        if (session.placements.some((placement) => isShuntingPositionId(placement.locationId))) {
          throw new SessionError(
            'Fahrzeuge stehen auf Rangierpositionen. Den Auftrag abbrechen und den Istzustand in Standorten erfassen.',
          );
        }
        return { ...order, status: 'discarded', closedAt: now };
      },
      (order) => ({
        action: 'orderDiscarded',
        summary: `${orderNumberLabel(order.number)} verworfen.`,
      }),
    );
  }

  private async activeSession(sessionId: string): Promise<Session> {
    const session = await this.db.sessions.get(sessionId);
    if (!session || session.deleted) throw new NotFoundError('Der Betriebstag');
    if (session.status !== 'active') throw new SessionError('Der Betriebstag läuft nicht.');
    return session;
  }

  private async addHistory(session: Session, action: HistoryAction, summary: string) {
    const sequence = await this.db.history
      .where('[sessionId+sequence]')
      .between([session.id, 0], [session.id, Infinity])
      .count();
    await this.db.history.add({
      id: createId(),
      sessionId: session.id,
      sequence: sequence + 1,
      action,
      stateRevision: session.stateRevision,
      at: this.clock(),
      summary,
    });
  }

  private async change(
    orderId: string,
    expectedRevision: number,
    apply: (order: OrderRecord, session: Session, now: string) => Promise<OrderRecord>,
    history?: (order: OrderRecord, session: Session) => { action: HistoryAction; summary: string },
  ): Promise<OrderRecord> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history],
      async () => {
        const current = await this.db.orders.get(orderId);
        if (!current || current.deleted) throw new NotFoundError('Der Auftrag');
        if (current.revision !== expectedRevision) throw new ConcurrentEditError('Der Auftrag');
        if (current.status !== 'selected')
          throw new SessionError('Der Auftrag ist nicht mehr offen.');
        const session = await this.activeSession(current.sessionId);
        const touched = touch(current, this.clock);
        const next = await apply(touched, session, touched.updatedAt);
        await this.db.orders.put(next);
        if (history) {
          const entry = history(next, session);
          await this.addHistory(session, entry.action, entry.summary);
        }
        return next;
      },
    );
  }
}
