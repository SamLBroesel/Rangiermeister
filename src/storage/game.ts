// Spielablauf (Phase 5): Auftrag nach der realen Ausführung abschließen, abbrechen mit
// Istzustand, Zwischenstand erfassen und Zustand korrigieren. Jede Änderung prüft den erfassten
// Zustand unabhängig, erhöht die Zustandsrevision und schreibt die Historie in derselben
// Transaktion. Korrekturen machen alte Lösungen ungültig (Revision).
import { createId, systemClock, touch, type Clock } from '../domain/entity';
import { applyEventChange, eventLabels, type SessionEvent } from '../domain/session/events';
import { checkCapturedState, unmetGoal } from '../domain/session/gameState';
import {
  currentSolutions,
  orderNumberLabel,
  type OrderRecord,
} from '../domain/session/orderRecord';
import { builtInScenarioId, runOf } from '../domain/session/scenario';
import type { HistoryAction, Placement, Session } from '../domain/session/session';
import { buildNetwork } from '../domain/shunting/network';
import type { OrderSolution } from '../domain/shunting/order';
import { createModel, stateFromPlacements } from '../domain/shunting/state';
import type { TrackSystem } from '../domain/track/catalog';
import type { RangiermeisterDatabase } from './db';
import { rememberSessionState } from './layoutStates';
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
      const scenario = session.scenario;
      const advanced =
        scenario && order.scenarioStep === scenario.progress
          ? { ...session, scenario: { ...scenario, progress: scenario.progress + 1 } }
          : session;
      await this.recordScenarioRun(advanced, now);
      return this.saveState(
        advanced,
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
      [this.db.sessions, this.db.orders, this.db.history, this.db.layoutStates],
      async () => {
        const session = await this.activeSession(sessionId, expectedRevision);
        const open = (await this.db.orders.where('sessionId').equals(sessionId).toArray()).find(
          (order) => !order.deleted && order.status === 'selected',
        );
        // Rangierpositionen nur im Zwischenstand eines offenen Auftrags.
        this.validate(session, placements, system, open !== undefined);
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

  /** Szenario: aktuellen Schritt überspringen (Ziel schon erfüllt oder nicht lösbar). */
  async skipScenarioStep(
    sessionId: string,
    expectedRevision: number,
    reason: string,
  ): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history, this.db.layoutStates, this.db.scenarios],
      async () => {
        const session = await this.activeSession(sessionId, expectedRevision);
        const scenario = session.scenario;
        if (!scenario || scenario.progress >= scenario.steps.length) {
          throw new SessionError('Es gibt keinen offenen Szenarioschritt.');
        }
        await this.requireNoOpenOrder(sessionId);
        const touched = touch(session, this.clock);
        const next: Session = {
          ...touched,
          scenario: {
            ...scenario,
            progress: scenario.progress + 1,
            skipped: (scenario.skipped ?? 0) + 1,
          },
        };
        await this.db.sessions.put(next);
        await this.recordScenarioRun(next, touched.updatedAt);
        await this.history(
          next,
          'scenarioStepSkipped',
          `Szenarioauftrag ${scenario.progress + 1} übersprungen: ${reason}`,
        );
        return next;
      },
    );
  }

  /**
   * Abgeschlossenes Szenario verlassen und den Betriebstag frei weiterspielen: Der Zustand bleibt,
   * es gibt wieder normale Auftragsangebote. Der Lauf steht bereits in der Rangliste.
   */
  async continueAfterScenario(sessionId: string, expectedRevision: number): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history, this.db.layoutStates],
      async () => {
        const session = await this.activeSession(sessionId, expectedRevision);
        const scenario = session.scenario;
        if (!scenario || scenario.progress < scenario.steps.length) {
          throw new SessionError('Das Szenario ist noch nicht abgeschlossen.');
        }
        await this.requireNoOpenOrder(sessionId);
        const { scenario: _done, ...rest } = touch(session, this.clock);
        void _done;
        const next: Session = { ...rest, mode: 'solo' };
        await this.db.sessions.put(next);
        await this.history(
          next,
          'scenarioFinished',
          `Szenario „${scenario.name}“ abgeschlossen, Betriebstag wird frei fortgesetzt.`,
        );
        return next;
      },
    );
  }

  /** Vorgeschlagenes Ereignis speichern (nur ohne offenen Auftrag und ohne anderen Vorschlag). */
  async proposeEvent(
    sessionId: string,
    expectedRevision: number,
    event: SessionEvent,
  ): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history, this.db.layoutStates],
      async () => {
        const session = await this.activeSession(sessionId, expectedRevision);
        await this.requireNoOpenOrder(sessionId);
        const events = session.events ?? [];
        if (events.some((entry) => entry.status === 'proposed')) {
          throw new SessionError('Es ist bereits ein Ereignis vorgeschlagen.');
        }
        const next: Session = { ...touch(session, this.clock), events: [...events, event] };
        await this.db.sessions.put(next);
        await this.history(
          next,
          'eventProposed',
          `Ereignis „${eventLabels[event.kind]}“: ${event.text}`,
        );
        return next;
      },
    );
  }

  /**
   * Ereignis nach realer Umsetzung bestätigen. Fahrzeugereignisse ändern Fahrzeuge und Zustand
   * (neue Revision, alte Lösungen ungültig); atmosphärische Bedingungen werden aktiv.
   */
  async confirmEvent(
    sessionId: string,
    expectedRevision: number,
    eventId: string,
    system: TrackSystem,
  ): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.history, this.db.layoutStates],
      async () => {
        const session = await this.activeSession(sessionId, expectedRevision);
        await this.requireNoOpenOrder(sessionId);
        const event = (session.events ?? []).find((entry) => entry.id === eventId);
        if (event?.status !== 'proposed')
          throw new SessionError('Das Ereignis ist nicht mehr offen.');
        const mark = (status: SessionEvent['status']) =>
          (session.events ?? []).map((entry) =>
            entry.id === eventId ? { ...entry, status } : entry,
          );
        if (!event.change) {
          const next: Session = { ...touch(session, this.clock), events: mark('active') };
          await this.db.sessions.put(next);
          await this.history(next, 'eventConfirmed', `„${eventLabels[event.kind]}“ gilt jetzt.`);
          return next;
        }
        const changed = applyEventChange(session, event.change);
        this.validate(changed, changed.placements, system);
        const touched = touch(changed, this.clock);
        const next: Session = {
          ...touched,
          // Mit Dauer (Lokschaden, Inspektion) gilt das Ereignis danach als Bedingung weiter.
          events: mark(event.untilCompleted !== undefined ? 'active' : 'done'),
          stateRevision: session.stateRevision + 1,
        };
        await this.db.sessions.put(next);
        await rememberSessionState(this.db, next, this.clock);
        await this.history(
          next,
          'eventConfirmed',
          `„${eventLabels[event.kind]}“ umgesetzt: ${event.text}`,
        );
        return next;
      },
    );
  }

  async skipEvent(sessionId: string, expectedRevision: number, eventId: string): Promise<Session> {
    return this.setEventStatus(
      sessionId,
      expectedRevision,
      eventId,
      'proposed',
      'skipped',
      'eventSkipped',
      'übersprungen',
    );
  }

  async endEvent(sessionId: string, expectedRevision: number, eventId: string): Promise<Session> {
    return this.setEventStatus(
      sessionId,
      expectedRevision,
      eventId,
      'active',
      'done',
      'eventEnded',
      'beendet',
    );
  }

  private async setEventStatus(
    sessionId: string,
    expectedRevision: number,
    eventId: string,
    from: SessionEvent['status'],
    to: SessionEvent['status'],
    action: HistoryAction,
    verb: string,
  ): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.history, this.db.layoutStates],
      async () => {
        const session = await this.activeSession(sessionId, expectedRevision);
        const event = (session.events ?? []).find((entry) => entry.id === eventId);
        if (event?.status !== from)
          throw new SessionError('Das Ereignis ist nicht in diesem Zustand.');
        const next: Session = {
          ...touch(session, this.clock),
          events: (session.events ?? []).map((entry) =>
            entry.id === eventId ? { ...entry, status: to } : entry,
          ),
        };
        await this.db.sessions.put(next);
        await this.history(next, action, `Ereignis „${eventLabels[event.kind]}“ ${verb}.`);
        return next;
      },
    );
  }

  private async requireNoOpenOrder(sessionId: string) {
    const open = (await this.db.orders.where('sessionId').equals(sessionId).toArray()).some(
      (order) => !order.deleted && order.status === 'selected',
    );
    if (open)
      throw new SessionError(
        'Während eines offenen Auftrags gibt es keine Ereignisse oder Szenarioschritte.',
      );
  }

  private async history(session: Session, action: HistoryAction, summary: string) {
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
      at: session.updatedAt,
      summary,
    });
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

  private validate(
    session: Session,
    placements: readonly Placement[],
    system: TrackSystem,
    allowShunting = false,
  ) {
    const network = buildNetwork(session.layout, system);
    const model = createModel(network, session.vehicles);
    const name = (id: string) => session.vehicles.find((v) => v.id === id)?.name ?? id;
    const problems = checkCapturedState(session.layout, model, placements, name, allowShunting);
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
      [this.db.sessions, this.db.orders, this.db.history, this.db.layoutStates, this.db.scenarios],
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

  /**
   * Letzter Szenarioschritt erledigt oder übersprungen: Lauf am Szenario vermerken (Anzahl
   * gespielt, Bestzeit, Rangliste). Fehlt das Szenario (gelöscht), bleibt es beim Betriebstag.
   */
  private async recordScenarioRun(session: Session, finishedAt: string): Promise<void> {
    const progress = session.scenario;
    if (!progress || progress.progress < progress.steps.length) return;
    let scenario = await this.db.scenarios.get(progress.scenarioId);
    // Mitgeliefertes Szenario inzwischen unter seiner festen ID zusammengeführt.
    if (scenario?.deleted && scenario.builtInId) {
      scenario = await this.db.scenarios.get(builtInScenarioId(scenario.builtInId));
    }
    if (!scenario || scenario.deleted) return;
    const runs = scenario.runs ?? [];
    const run = runOf(session, finishedAt, runs);
    if (!run) return;
    await this.db.scenarios.put({ ...touch(scenario, this.clock), runs: [...runs, run] });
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
    await rememberSessionState(this.db, next, this.clock);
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
