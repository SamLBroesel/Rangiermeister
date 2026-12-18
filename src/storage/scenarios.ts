// Szenarien: anlegen (aus einem gespielten Betriebstag), auflisten, löschen
// (Tombstone) und als Aufstellungsentwurf starten. Die reale Aufstellung bestätigt der Spieler wie
// bei jedem Betriebstag.
import { createId, newMeta, systemClock, tombstone, touch, type Clock } from '../domain/entity';
import { checkCapturedState } from '../domain/session/gameState';
import {
  builtInScenarioId,
  mergeRuns,
  scenarioFromSession,
  scenarioSchemaVersion,
  type Scenario,
  type ScenarioDraft,
} from '../domain/session/scenario';
import { sessionSchemaVersion, type Session } from '../domain/session/session';
import { buildNetwork } from '../domain/shunting/network';
import { createModel } from '../domain/shunting/state';
import type { TrackSystem } from '../domain/track/catalog';
import { validateLayout } from '../domain/track/validation';
import type { RangiermeisterDatabase } from './db';
import { NotFoundError } from './repository';
import { SessionError } from './sessions';

const newest = <T extends { updatedAt: string }>(a: T, b: T) =>
  b.updatedAt.localeCompare(a.updatedAt);

export class ScenarioRepository {
  constructor(
    readonly db: RangiermeisterDatabase,
    private readonly clock: Clock = systemClock,
  ) {}

  async listScenarios(): Promise<Scenario[]> {
    return (await this.db.scenarios.toArray()).filter((s) => !s.deleted).sort(newest);
  }

  async createFromSession(sessionId: string, name: string, description = ''): Promise<Scenario> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.orders, this.db.scenarios],
      async () => {
        const session = await this.db.sessions.get(sessionId);
        if (!session || session.deleted) throw new NotFoundError('Der Betriebstag');
        const orders = (await this.db.orders.where('sessionId').equals(sessionId).toArray()).filter(
          (order) => !order.deleted,
        );
        const result = scenarioFromSession(session, orders, name, description);
        if (!result.ok) throw new SessionError(result.reason);
        const scenario: Scenario = {
          ...newMeta(scenarioSchemaVersion, this.clock),
          ...result.draft,
        };
        await this.db.scenarios.add(scenario);
        return scenario;
      },
    );
  }

  /** Szenario zu einer ID; ein zusammengeführtes mitgeliefertes Szenario unter seiner festen ID. */
  async getScenario(id: string): Promise<Scenario | null> {
    let scenario = await this.db.scenarios.get(id);
    if (scenario?.deleted && scenario.builtInId) {
      scenario = await this.db.scenarios.get(builtInScenarioId(scenario.builtInId));
    }
    return scenario && !scenario.deleted ? scenario : null;
  }

  /** Name für die Rangliste am Lauf eines Betriebstags speichern (leer = ohne Namen). */
  async nameRun(scenarioId: string, sessionId: string, playerName: string): Promise<void> {
    await this.db.transaction('rw', this.db.scenarios, async () => {
      const scenario = await this.getScenario(scenarioId);
      if (!scenario) return;
      const runs = scenario.runs ?? [];
      const run = runs.find((entry) => entry.sessionId === sessionId);
      if (!run) return;
      const name = playerName.trim().slice(0, 40);
      if ((run.playerName ?? '') === name) return;
      const { playerName: _old, ...rest } = run;
      void _old;
      const named = name ? { ...rest, playerName: name } : rest;
      await this.db.scenarios.put({
        ...touch(scenario, this.clock),
        runs: runs.map((entry) => (entry === run ? named : entry)),
      });
    });
  }

  /** Generiertes Szenario speichern (bereits per compileScenario geprüft). */
  async addScenario(draft: ScenarioDraft): Promise<Scenario> {
    const scenario: Scenario = { ...newMeta(scenarioSchemaVersion, this.clock), ...draft };
    await this.db.scenarios.add(scenario);
    return scenario;
  }

  /**
   * Mitgeliefertes Szenario übernehmen bzw. auf einen neuen Stand der Vorlage bringen. Gespielte
   * Läufe bleiben erhalten; die ID bleibt stabil, damit Läufe gültig bleiben.
   */
  async upsertBuiltIn(draft: ScenarioDraft & { builtInId: string }): Promise<Scenario> {
    await this.consolidateBuiltIns();
    return this.db.transaction('rw', this.db.scenarios, async () => {
      const id = builtInScenarioId(draft.builtInId);
      const existing = await this.db.scenarios.get(id);
      const next: Scenario = existing
        ? { ...touch(existing, this.clock), ...draft, deleted: false, runs: existing.runs ?? [] }
        : { ...newMeta(scenarioSchemaVersion, this.clock, id), ...draft };
      await this.db.scenarios.put(next);
      return next;
    });
  }

  /**
   * Mitgelieferte Szenarien unter ihrer festen ID zusammenführen. Ältere Stände legten sie je
   * Gerät mit zufälliger ID an; nach dem Abgleich gab es sie dann doppelt. Der neueste Stand gilt,
   * Läufe aller Kopien bleiben erhalten, die Kopien werden
   * gelöscht (Tombstone, damit es auch auf den anderen Geräten aufgeräumt wird).
   */
  async consolidateBuiltIns(): Promise<number> {
    return this.db.transaction('rw', this.db.scenarios, async () => {
      const rows = (await this.db.scenarios.toArray()).filter((s) => s.builtInId);
      const groups = new Map<string, Scenario[]>();
      for (const row of rows) {
        const key = row.builtInId ?? '';
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }
      let merged = 0;
      for (const [builtInId, group] of groups) {
        const id = builtInScenarioId(builtInId);
        const strays = group.filter((s) => s.id !== id && !s.deleted);
        if (strays.length === 0) continue;
        const target = group.find((s) => s.id === id);
        const live = group.filter((s) => !s.deleted);
        const content = [...live].sort(
          (a, b) =>
            (b.builtInVersion ?? 0) - (a.builtInVersion ?? 0) ||
            b.updatedAt.localeCompare(a.updatedAt),
        )[0];
        if (!content) continue;
        const meta = target
          ? touch(target, this.clock)
          : newMeta(scenarioSchemaVersion, this.clock, id);
        await this.db.scenarios.put({
          ...content,
          id,
          createdAt: meta.createdAt,
          updatedAt: meta.updatedAt,
          revision: meta.revision,
          deleted: false,
          runs: mergeRuns(...live.map((s) => s.runs ?? [])),
        });
        for (const stray of strays) await this.db.scenarios.put(tombstone(stray, this.clock));
        merged += strays.length;
      }
      return merged;
    });
  }

  async deleteScenario(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.scenarios, async () => {
      const scenario = await this.db.scenarios.get(id);
      if (!scenario || scenario.deleted) return;
      await this.db.scenarios.put(tombstone(scenario, this.clock));
    });
  }

  /** Szenario als Aufstellungsentwurf anlegen (ersetzt einen anderen Entwurf). */
  async startScenario(scenarioId: string, system: TrackSystem): Promise<Session> {
    return this.db.transaction(
      'rw',
      [this.db.sessions, this.db.scenarios, this.db.history],
      async () => {
        const scenario = await this.db.scenarios.get(scenarioId);
        if (!scenario || scenario.deleted) throw new NotFoundError('Das Szenario');
        if (system.id !== scenario.trackSystemId) throw new SessionError('Falsches Gleissystem.');
        const open = (await this.db.sessions.toArray()).filter(
          (session) => !session.deleted && session.status !== 'ended',
        );
        if (open.some((session) => session.status === 'active')) {
          throw new SessionError('Es läuft bereits ein Betriebstag. Bitte erst beenden.');
        }
        if (!validateLayout(scenario.layout, system).canRelease) {
          throw new SessionError('Die Anlage des Szenarios ist nicht fehlerfrei prüfbar.');
        }
        const start = scenario.start;
        const model = createModel(buildNetwork(scenario.layout, system), scenario.vehicles);
        const problems = checkCapturedState(scenario.layout, model, start, (id) => id);
        if (problems.length > 0) {
          throw new SessionError(`Startlage ungültig: ${problems.join(' ')}`);
        }
        for (const draft of open) await this.db.sessions.put(tombstone(draft, this.clock));
        const wagons = scenario.vehicles.filter((v) => v.kind === 'wagon').length;
        const session: Session = {
          ...newMeta(sessionSchemaVersion, this.clock),
          status: 'setup',
          mode: 'scenario',
          layoutId: scenario.layoutId,
          layoutName: scenario.layoutName,
          layoutRevision: 0,
          trackSystemId: scenario.trackSystemId,
          layout: structuredClone(scenario.layout),
          vehicles: structuredClone(scenario.vehicles),
          traits: structuredClone(scenario.traits),
          settings: {
            locomotiveCount: scenario.locomotives.length,
            wagonCount: wagons,
            dieRoll: null,
            endCondition: { kind: 'free' },
          },
          setup: {
            seed: 0,
            locomotives: structuredClone(scenario.locomotives),
            placements: structuredClone(start),
            compactedLocationIds: [],
          },
          placements: structuredClone(start),
          stateRevision: 0,
          confirmedAt: null,
          endedAt: null,
          scenario: {
            scenarioId: scenario.id,
            name: scenario.name,
            steps: structuredClone(scenario.steps),
            progress: 0,
            ...(scenario.intro ? { intro: scenario.intro } : {}),
            ...(scenario.outro ? { outro: scenario.outro } : {}),
          },
        };
        await this.db.sessions.add(session);
        await this.db.history.add({
          id: createId(),
          sessionId: session.id,
          sequence: 1,
          action: 'scenarioPrepared',
          stateRevision: 0,
          at: session.createdAt,
          summary: `Szenario „${scenario.name}“ vorbereitet.`,
        });
        return session;
      },
    );
  }
}
