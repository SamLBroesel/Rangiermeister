// Zustand je Anlage speichern. rememberSessionState wird innerhalb der Transaktionen der
// Betriebstag-Repositories aufgerufen (Tabelle layoutStates muss dort enthalten sein).
import { newMeta, systemClock, touch, type Clock } from '../domain/entity';
import { layoutStateSchemaVersion, type LayoutState } from '../domain/setup/layoutState';
import { defaultSetupOptions, type SetupOptions } from '../domain/setup/positions';
import type { Placement, Session } from '../domain/session/session';
import type { RangiermeisterDatabase } from './db';
import { ConcurrentEditError } from './repository';

async function upsert(
  db: RangiermeisterDatabase,
  clock: Clock,
  layoutId: string,
  change: Partial<Pick<LayoutState, 'placements' | 'options' | 'sessionId'>>,
): Promise<LayoutState> {
  const current = await db.layoutStates.get(layoutId);
  const next: LayoutState =
    current && !current.deleted
      ? { ...touch(current, clock), ...change }
      : {
          ...newMeta(layoutStateSchemaVersion, clock, layoutId),
          ...(current ? { revision: current.revision + 1, createdAt: current.createdAt } : {}),
          layoutId,
          placements: [],
          options: { ...defaultSetupOptions },
          sessionId: null,
          ...change,
        };
  await db.layoutStates.put(structuredClone(next));
  return next;
}

/** Bestätigter Zustand eines Betriebstags wird zum Zustand der Anlage. */
export function rememberSessionState(
  db: RangiermeisterDatabase,
  session: Session,
  clock: Clock = systemClock,
): Promise<LayoutState> {
  return upsert(db, clock, session.layoutId, {
    placements: session.placements,
    sessionId: session.id,
  });
}

export class LayoutStateRepository {
  constructor(
    readonly db: RangiermeisterDatabase,
    private readonly clock: Clock = systemClock,
  ) {}

  async getState(layoutId: string): Promise<LayoutState | undefined> {
    const state = await this.db.layoutStates.get(layoutId);
    return state && !state.deleted ? state : undefined;
  }

  async listStates(): Promise<LayoutState[]> {
    return (await this.db.layoutStates.toArray()).filter((state) => !state.deleted);
  }

  /**
   * Von Hand bestätigter Zustand („steht real so auf der Anlage“). Gesperrt, solange ein
   * Betriebstag läuft – dann gilt dessen Zustand (Korrektur im Betriebstag).
   */
  async saveManual(
    layoutId: string,
    placements: readonly Placement[],
    options: SetupOptions,
    expectedRevision: number | null,
  ): Promise<LayoutState> {
    return this.db.transaction('rw', [this.db.layoutStates, this.db.sessions], async () => {
      const active = (await this.db.sessions.toArray()).some(
        (session) => !session.deleted && session.status === 'active',
      );
      if (active) {
        throw new Error('Während eines laufenden Betriebstags wird der Zustand dort korrigiert.');
      }
      const current = await this.getState(layoutId);
      if ((current?.revision ?? null) !== expectedRevision) {
        throw new ConcurrentEditError('Der Anlagenzustand');
      }
      return upsert(this.db, this.clock, layoutId, {
        placements: [...placements],
        options,
        sessionId: null,
      });
    });
  }

  /** Einstellungen merken (beim Start eines Betriebstags), Zustand bleibt unverändert. */
  async saveOptions(layoutId: string, options: SetupOptions): Promise<void> {
    await this.db.transaction('rw', this.db.layoutStates, async () => {
      const current = await this.getState(layoutId);
      if (current && JSON.stringify(current.options) === JSON.stringify(options)) return;
      await upsert(this.db, this.clock, layoutId, { options });
    });
  }
}
