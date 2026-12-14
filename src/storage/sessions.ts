// Betriebstage: Entwurf der Aufstellung, verbindliche Bestätigung, Ende. Jede Zustandsänderung
// geschieht in einer Transaktion zusammen mit dem Historieneintrag; Revisionen werden geprüft.
// Es gibt höchstens einen laufenden Betriebstag und höchstens einen Aufstellungsentwurf.
import { createId, newMeta, systemClock, tombstone, touch, type Clock } from '../domain/entity';
import {
  sessionSchemaVersion,
  type HistoryAction,
  type HistoryEntry,
  type Session,
  type SessionTrait,
  type SessionVehicle,
  type Setup,
  type SetupSettings,
} from '../domain/session/session';
import type { GameMode } from '../domain/session/gameState';
import { checkPlacements } from '../domain/session/setupCheck';
import type { TrackSystem } from '../domain/track/catalog';
import { contentOf } from '../domain/track/layout';
import { validateLayout } from '../domain/track/validation';
import { plural } from '../domain/text';
import type { RangiermeisterDatabase } from './db';
import { rememberSessionState } from './layoutStates';
import { ConcurrentEditError, NotFoundError } from './repository';
import { closeLocations } from '../domain/track/locations';

export class SessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionError';
  }
}

export interface DraftInput {
  layoutId: string;
  system: TrackSystem;
  vehicles: readonly SessionVehicle[];
  traits: readonly SessionTrait[];
  settings: SetupSettings;
  setup: Setup;
  mode?: GameMode;
  players?: string[];
  /** In der Aufstellung abgewählte Standorte: im Betriebstag quasi nicht vorhanden. */
  closedLocationIds?: readonly string[];
}

const newestFirst = (a: Session, b: Session) => b.createdAt.localeCompare(a.createdAt);

export class SessionRepository {
  constructor(
    readonly db: RangiermeisterDatabase,
    private readonly clock: Clock = systemClock,
  ) {}

  async listSessions(): Promise<Session[]> {
    const all = await this.db.sessions.toArray();
    return all.filter((session) => !session.deleted).sort(newestFirst);
  }

  /** Laufender Betriebstag, sonst der offene Aufstellungsentwurf, sonst undefined. */
  async currentSession(): Promise<Session | undefined> {
    const open = (await this.listSessions()).filter((session) => session.status !== 'ended');
    return open.find((session) => session.status === 'active') ?? open[0];
  }

  async getSession(id: string): Promise<Session | undefined> {
    const session = await this.db.sessions.get(id);
    return session && !session.deleted ? session : undefined;
  }

  async listHistory(sessionId: string): Promise<HistoryEntry[]> {
    return this.db.history
      .where('[sessionId+sequence]')
      .between([sessionId, 0], [sessionId, Infinity])
      .toArray()
      .then((entries) => entries.filter((entry) => !entry.deleted));
  }

  /**
   * Speichert eine erzeugte Aufstellung als Entwurf und friert Anlage, beteiligte Fahrzeuge und
   * Eigenschaften ein. Ein älterer Entwurf wird verworfen; ein laufender Betriebstag verhindert
   * einen neuen.
   */
  async saveDraft(input: DraftInput): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.layouts, this.db.history],
      async () => {
        const layout = await this.db.layouts.get(input.layoutId);
        if (!layout || layout.deleted) throw new NotFoundError('Die Anlage');
        if (layout.status !== 'released' || !validateLayout(layout, input.system).canRelease) {
          throw new SessionError(
            'Nur freigegebene, fehlerfreie Anlagen können aufgestellt werden.',
          );
        }
        const open = (await this.db.sessions.toArray()).filter(
          (session) => !session.deleted && session.status !== 'ended',
        );
        if (open.some((session) => session.status === 'active')) {
          throw new SessionError('Es läuft bereits ein Betriebstag. Bitte erst beenden.');
        }
        const content = closeLocations(contentOf(layout), input.closedLocationIds ?? []);
        const usedIds = new Set(input.setup.placements.map((placement) => placement.vehicleId));
        const vehicles = input.vehicles.filter((vehicle) => usedIds.has(vehicle.id));
        const traitIds = new Set(
          input.setup.locomotives.map((locomotive) => locomotive.traitId).filter((id) => id !== ''),
        );
        const traits = input.traits.filter((trait) => traitIds.has(trait.id));
        const problems = checkPlacements(
          content,
          input.system,
          vehicles,
          input.setup.placements,
          input.setup.locomotives,
        );
        if (traits.length !== traitIds.size) problems.push('Eine zugewiesene Eigenschaft fehlt.');
        if (problems.length > 0)
          throw new SessionError(`Aufstellung ungültig: ${problems.join(' ')}`);

        for (const draft of open) await this.db.sessions.put(tombstone(draft, this.clock));
        const session: Session = {
          ...newMeta(sessionSchemaVersion, this.clock),
          status: 'setup',
          mode: input.mode ?? 'solo',
          ...(input.players ? { players: [...input.players] } : {}),
          layoutId: layout.id,
          layoutName: layout.name,
          layoutRevision: layout.revision,
          trackSystemId: layout.trackSystemId,
          layout: structuredClone(content),
          vehicles: structuredClone(vehicles),
          traits: structuredClone(traits),
          settings: { ...input.settings },
          setup: structuredClone(input.setup),
          placements: structuredClone(input.setup.placements),
          stateRevision: 0,
          confirmedAt: null,
          endedAt: null,
        };
        await this.db.sessions.add(session);
        return session;
      },
    );
  }

  /** Die reale Aufstellung ist erfolgt: Zustand wird verbindlich (Revision 1). */
  async confirmSetup(id: string, expectedRevision: number): Promise<Session> {
    return this.change(
      id,
      expectedRevision,
      'setup',
      'setupConfirmed',
      (session, now) => ({
        ...session,
        status: 'active',
        stateRevision: 1,
        confirmedAt: now,
        placements: structuredClone(session.setup.placements),
      }),
      (session) =>
        `Aufstellung auf „${session.layoutName}“ bestätigt: ${plural(session.setup.locomotives.length, 'Lok', 'Loks')}, ${plural(session.placements.length - session.setup.locomotives.length, 'Wagen', 'Wagen')}.`,
    );
  }

  async endSession(id: string, expectedRevision: number): Promise<Session> {
    return this.change(
      id,
      expectedRevision,
      'active',
      'sessionEnded',
      (session, now) => ({
        ...session,
        status: 'ended',
        endedAt: now,
      }),
      () => 'Betriebstag beendet.',
    );
  }

  /** Entwurf verwerfen (noch nichts real aufgestellt). */
  async discardDraft(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.sessions, async () => {
      const session = await this.db.sessions.get(id);
      if (!session || session.deleted || session.status !== 'setup') return;
      await this.db.sessions.put(tombstone(session, this.clock));
    });
  }

  private async change(
    id: string,
    expectedRevision: number,
    requiredStatus: Session['status'],
    action: HistoryAction,
    apply: (session: Session, now: string) => Session,
    summary: (session: Session) => string,
  ): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.history, this.db.orders, this.db.layoutStates],
      async () => {
        const current = await this.db.sessions.get(id);
        if (!current || current.deleted) throw new NotFoundError('Der Betriebstag');
        if (current.revision !== expectedRevision) throw new ConcurrentEditError('Der Betriebstag');
        if (current.status !== requiredStatus) {
          throw new SessionError(
            'Der Betriebstag ist nicht mehr in diesem Zustand. Bitte neu laden.',
          );
        }
        if (action === 'sessionEnded') {
          const open = (await this.db.orders.where('sessionId').equals(id).toArray()).some(
            (order) => !order.deleted && order.status === 'selected',
          );
          if (open) {
            throw new SessionError(
              'Ein Auftrag ist noch offen. Schließe ihn ab oder brich ihn ab und erfasse den Istzustand.',
            );
          }
        }
        if (action === 'setupConfirmed') {
          const active = (await this.db.sessions.where('status').equals('active').toArray()).filter(
            (s) => !s.deleted,
          );
          if (active.length > 0) throw new SessionError('Es läuft bereits ein Betriebstag.');
        }
        const touched = touch(current, this.clock);
        const next = apply(touched, touched.updatedAt);
        const sequence = (await this.listHistory(id)).length + 1;
        await this.db.sessions.put(next);
        if (action === 'setupConfirmed') await rememberSessionState(this.db, next, this.clock);
        await this.db.history.add({
          id: createId(),
          sessionId: id,
          sequence,
          action,
          stateRevision: next.stateRevision,
          at: touched.updatedAt,
          summary: summary(next),
        });
        return next;
      },
    );
  }
}
