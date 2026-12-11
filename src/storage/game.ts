// Spielablauf (Phase 5): Auftrag nach der realen Ausführung abschließen, abbrechen mit
// Istzustand, Zwischenstand erfassen und Zustand korrigieren. Jede Änderung prüft den erfassten
// Zustand unabhängig, erhöht die Zustandsrevision und schreibt die Historie in derselben
// Transaktion. Korrekturen machen alte Lösungen ungültig (Revision).
import { createId, systemClock, touch, type Clock } from '../domain/entity';
import { checkCapturedState, unmetGoal } from '../domain/session/gameState';
import {
  currentSolutions,
  orderNumberLabel,
  type OrderRecord,
} from '../domain/session/orderRecord';
import type { HistoryAction, Placement, Session } from '../domain/session/session';
import { buildNetwork } from '../domain/shunting/network';
import type { OrderSolution } from '../domain/shunting/order';
import { createModel, stateFromPlacements } from '../domain/shunting/state';
import type { TrackSystem } from '../domain/track/catalog';
import type { RangiermeisterDatabase } from './db';
import { ConcurrentEditError, NotFoundError } from './repository';
import { SessionError } from './sessions';

export interface Expected {
  sessionRevision: number;
  orderRevision?: number;
}

export class GameRepository {
  constructor(
    readonly db: RangiermeisterDatabase,
    private readonly clock: Clock = systemClock,
  ) {}

  /** Der Spieler hat real rangiert; der erfasste Zustand muss das Auftragsziel erfüllen. */
  async completeOrder(
    orderId: string,
    expected: Expected,
    placements: readonly Placement[],
    system: TrackSystem,
  ): Promise<Session> {
    return this.withOrder(orderId, expected, async (order, session) => {
      if (!order.locoId) throw new SessionError('Wähle zuerst die Lok, mit der du rangiert hast.');
      const { model } = this.validate(session, placements, system);
      const solutions = currentSolutions(order, session.stateRevision) ?? order.offer.solutions;
      const goal = solutions[order.locoId]?.goal ?? order.offer.goal;
      const unmet = unmetGoal(
        session.layout,
        model,
        stateFromPlacements(model, placements),
        goal,
        (id) => id,
      );
      if (unmet.length > 0) {
        throw new SessionError(
          `Das Auftragsziel ist im erfassten Zustand nicht erfüllt: ${unmet.join(' ')}`,
        );
      }
      const now = this.clock();
      await this.db.orders.put({ ...touch(order, this.clock), status: 'completed', closedAt: now });
      return this.saveState(
        session,
        placements,
        'orderCompleted',
        `${orderNumberLabel(order.number)} erledigt: ${order.offer.text}`,
      );
    });
  }

  /** Abbruch: Der erfasste Istzustand wird verbindlich; die reale Anlage wird nicht zurückgesetzt. */
  async abortOrder(
    orderId: string,
    expected: Expected,
    placements: readonly Placement[],
    system: TrackSystem,
  ): Promise<Session> {
    return this.withOrder(orderId, expected, async (order, session) => {
      this.validate(session, placements, system);
      const now = this.clock();
      await this.db.orders.put({ ...touch(order, this.clock), status: 'aborted', closedAt: now });
      return this.saveState(
        session,
        placements,
        'orderAborted',
        `${orderNumberLabel(order.number)} abgebrochen, Istzustand erfasst.`,
      );
    });
  }

  /**
   * Zwischenstand (mit offenem Auftrag) oder Korrektur (ohne) erfassen. Lösungen des offenen
   * Auftrags werden damit ungültig und müssen neu berechnet werden.
   */
  async recordState(
    sessionId: string,
    expectedRevision: number,
    placements: readonly Placement[],
    system: TrackSystem,
  ): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history],
      async () => {
        const session = await this.activeSession(sessionId, expectedRevision);
        this.validate(session, placements, system);
        const open = (await this.db.orders.where('sessionId').equals(sessionId).toArray()).find(
          (order) => !order.deleted && order.status === 'selected',
        );
        return open
          ? this.saveState(
              session,
              placements,
              'stateRecorded',
              `Zwischenstand zu ${orderNumberLabel(open.number)} erfasst.`,
            )
          : this.saveState(session, placements, 'stateCorrected', 'Anlagenzustand korrigiert.');
      },
    );
  }

  /** Neu berechnete Lösungen für den offenen Auftrag nach einem Zwischenstand speichern. */
  async storeSolutions(
    orderId: string,
    expected: Expected,
    stateRevision: number,
    solutions: Record<string, OrderSolution>,
  ): Promise<void> {
    await this.withOrder(orderId, expected, async (order, session) => {
      if (stateRevision !== session.stateRevision) {
        throw new SessionError('Der Anlagenzustand hat sich inzwischen geändert.');
      }
      await this.db.orders.put({
        ...touch(order, this.clock),
        resolved: { stateRevision, solutions },
        revealedSteps: 0,
      });
      return session;
    });
  }

  private validate(session: Session, placements: readonly Placement[], system: TrackSystem) {
    const network = buildNetwork(session.layout, system);
    const model = createModel(network, session.vehicles);
    const name = (id: string) => session.vehicles.find((v) => v.id === id)?.name ?? id;
    const problems = checkCapturedState(session.layout, model, placements, name);
    if (problems.length > 0) throw new SessionError(problems.join(' '));
    return { model };
  }

  private async activeSession(sessionId: string, expectedRevision: number): Promise<Session> {
    const session = await this.db.sessions.get(sessionId);
    if (!session || session.deleted) throw new NotFoundError('Der Betriebstag');
    if (session.revision !== expectedRevision) throw new ConcurrentEditError('Der Betriebstag');
    if (session.status !== 'active') throw new SessionError('Der Betriebstag läuft nicht.');
    return session;
  }

  private async withOrder(
    orderId: string,
    expected: Expected,
    apply: (order: OrderRecord, session: Session) => Promise<Session>,
  ): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history],
      async () => {
        const order = await this.db.orders.get(orderId);
        if (!order || order.deleted) throw new NotFoundError('Der Auftrag');
        if (expected.orderRevision !== undefined && order.revision !== expected.orderRevision) {
          throw new ConcurrentEditError('Der Auftrag');
        }
        if (order.status !== 'selected')
          throw new SessionError('Der Auftrag ist nicht mehr offen.');
        const session = await this.activeSession(order.sessionId, expected.sessionRevision);
        return apply(order, session);
      },
    );
  }

  private async saveState(
    session: Session,
    placements: readonly Placement[],
    action: HistoryAction,
    summary: string,
  ): Promise<Session> {
    const touched = touch(session, this.clock);
    const next: Session = {
      ...touched,
      placements: structuredClone([...placements]),
      stateRevision: session.stateRevision + 1,
    };
    await this.db.sessions.put(next);
    const sequence = await this.db.history
      .where('[sessionId+sequence]')
      .between([session.id, 0], [session.id, Infinity])
      .count();
    await this.db.history.add({
      id: createId(),
      sessionId: session.id,
      sequence: sequence + 1,
      action,
      stateRevision: next.stateRevision,
      at: touched.updatedAt,
      summary,
    });
    return next;
  }
}
