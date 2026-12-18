// Szenarien (Phase 6). Ein Szenario hat eine definierte Startlage und eine feste
// Folge von Aufträgen. Es entsteht aus einem gespielten Betriebstag: Startlage = bestätigte
// Aufstellung, Ziele = erledigte Aufträge. Beim Spielen wird jeder Schritt mit unverändertem Ziel
// aus dem dann aktuellen Zustand neu gelöst und geprüft; ungeprüfte Schritte werden nie angeboten.
import type { EntityMeta } from '../entity';
import type { Difficulty } from '../shunting/order';
import type { LayoutContent } from '../track/layout';
import type { OrderRecord } from './orderRecord';
import type {
  Placement,
  ScenarioStep,
  Session,
  SessionLocomotive,
  SessionTrait,
  SessionVehicle,
} from './session';

export const scenarioSchemaVersion = 1;

export interface Scenario extends EntityMeta {
  name: string;
  description: string;
  layoutId: string;
  layoutName: string;
  trackSystemId: string;
  layout: LayoutContent;
  vehicles: SessionVehicle[];
  traits: SessionTrait[];
  locomotives: SessionLocomotive[];
  start: Placement[];
  steps: ScenarioStep[];
  sourceSessionId: string | null;
  /** Herkunft; fehlt = aus einem gespielten Betriebstag. */
  origin?: ScenarioOrigin;
  /** Mitgelieferte Szenarien: Kennung und Stand der Vorlage (data/scenarios). */
  builtInId?: string;
  builtInVersion?: number;
  /** Geschichte: Einleitung vor dem ersten und Abschluss nach dem letzten Auftrag. */
  intro?: string;
  outro?: string;
  difficulty?: Difficulty;
  /** Geschätzte Spieldauer in Minuten. */
  durationMin?: number;
  /** Vollständig gespielte Läufe. */
  runs?: ScenarioRun[];
}

export type ScenarioOrigin = 'session' | 'builtIn' | 'generated';

export const scenarioOriginLabels: Record<ScenarioOrigin, string> = {
  session: 'Aus Betriebstag',
  builtIn: 'Mitgeliefert',
  generated: 'Mit Claude generiert',
};

/**
 * Ein vollständig gespielter Lauf. Die Dauer reicht von der Bestätigung der Aufstellung bis zum
 * Abschluss des letzten Szenarioauftrags. Läufe mit übersprungenem Schritt zählen als gespielt,
 * bekommen aber keinen Ranglistenplatz.
 */
export interface ScenarioRun {
  sessionId: string;
  /** Laufende Nummer je Szenario, ab 1. */
  number: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  skippedSteps: number;
  /** Name für die Rangliste, auf der Abschlussseite eingegeben. */
  playerName?: string;
}

export interface RankedRun extends ScenarioRun {
  /** Ranglistenplatz (1 = Bestzeit); null bei übersprungenen Schritten. */
  rank: number | null;
}

/** Läufe mit Ranglistenplatz: zuerst die gewerteten nach Dauer, dann die übrigen nach Nummer. */
export function rankedRuns(runs: readonly ScenarioRun[]): RankedRun[] {
  const valid = runs
    .filter((run) => run.skippedSteps === 0)
    .sort((a, b) => a.durationMs - b.durationMs || a.number - b.number);
  const others = runs.filter((run) => run.skippedSteps > 0).sort((a, b) => a.number - b.number);
  return [
    ...valid.map((run, index) => ({ ...run, rank: index + 1 })),
    ...others.map((run) => ({ ...run, rank: null })),
  ];
}

export function bestRun(runs: readonly ScenarioRun[]): ScenarioRun | null {
  return rankedRuns(runs).find((run) => run.rank === 1) ?? null;
}

/**
 * Feste ID eines mitgelieferten Szenarios: Jedes Gerät legt es unter derselben ID an, damit der
 * Abgleich keine Doppel erzeugt.
 */
export function builtInScenarioId(builtInId: string): string {
  return `builtin-${builtInId}`;
}

/**
 * Läufe mehrerer Stände zusammenführen: je Betriebstag einmal (der mit Namen hat Vorrang), nach
 * Ende sortiert und neu nummeriert.
 */
export function mergeRuns(...lists: readonly (readonly ScenarioRun[])[]): ScenarioRun[] {
  const bySession = new Map<string, ScenarioRun>();
  for (const run of lists.flat()) {
    const known = bySession.get(run.sessionId);
    if (!known || (!known.playerName && run.playerName)) bySession.set(run.sessionId, run);
  }
  return [...bySession.values()]
    .sort(
      (a, b) => a.finishedAt.localeCompare(b.finishedAt) || a.sessionId.localeCompare(b.sessionId),
    )
    .map((run, index) => ({ ...run, number: index + 1 }));
}

/**
 * Abgleichskonflikt an einem Szenario (beide Geräte haben es geändert, etwa gespielt): Der neuere
 * Stand gilt, die Läufe beider Seiten bleiben erhalten.
 */
export function mergeScenarios(a: Scenario, b: Scenario): Scenario {
  const aNewer =
    a.updatedAt > b.updatedAt || (a.updatedAt === b.updatedAt && a.revision >= b.revision);
  const newer = aNewer ? a : b;
  return {
    ...newer,
    revision: Math.max(a.revision, b.revision) + 1,
    runs: mergeRuns(a.runs ?? [], b.runs ?? []),
  };
}

/** Lauf aus einem Betriebstag, dessen letzter Szenarioschritt gerade abgeschlossen wurde. */
export function runOf(
  session: Session,
  finishedAt: string,
  previous: readonly ScenarioRun[],
): ScenarioRun | null {
  if (!session.confirmedAt || !session.scenario) return null;
  if (previous.some((run) => run.sessionId === session.id)) return null;
  return {
    sessionId: session.id,
    number: Math.max(0, ...previous.map((run) => run.number)) + 1,
    startedAt: session.confirmedAt,
    finishedAt,
    durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(session.confirmedAt)),
    skippedSteps: session.scenario.skipped ?? 0,
  };
}

/** Dauer als „1:05:30“ bzw. „12:04“ (Minuten:Sekunden). */
export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}

/**
 * Kampagne (entfernt am 18.12.2026). Bleibt nur, damit gespeicherte Altdaten in Datenbank,
 * Abgleich und Sicherung lesbar bleiben; die App legt keine mehr an.
 */
export interface Campaign extends EntityMeta {
  name: string;
  scenarioIds: string[];
}

export type ScenarioDraft = Omit<Scenario, keyof EntityMeta>;

/** Szenario aus einem gespielten Betriebstag (ohne Fahrzeugereignisse) bilden. */
export function scenarioFromSession(
  session: Session,
  orders: readonly OrderRecord[],
  name: string,
  description: string,
): { ok: true; draft: ScenarioDraft } | { ok: false; reason: string } {
  if (session.status === 'setup') {
    return { ok: false, reason: 'Die Aufstellung ist noch nicht bestätigt.' };
  }
  if ((session.events ?? []).some((event) => event.change && event.status === 'done')) {
    return {
      ok: false,
      reason: 'Fahrzeuge wurden durch Ereignisse geändert; die Startlage ist nicht mehr eindeutig.',
    };
  }
  const steps = orders
    .filter((order) => order.status === 'completed')
    .sort((a, b) => a.number - b.number)
    .map((order) => ({ text: order.offer.text, offer: structuredClone(order.offer) }));
  if (steps.length === 0) {
    return { ok: false, reason: 'Es gibt noch keinen erledigten Auftrag als Szenarioziel.' };
  }
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, reason: 'Bitte einen Namen angeben.' };
  return {
    ok: true,
    draft: {
      name: trimmed,
      description: description.trim(),
      layoutId: session.layoutId,
      layoutName: session.layoutName,
      trackSystemId: session.trackSystemId,
      layout: structuredClone(session.layout),
      vehicles: structuredClone(session.vehicles),
      traits: structuredClone(session.traits),
      locomotives: structuredClone(session.setup.locomotives),
      start: structuredClone(session.setup.placements),
      steps,
      sourceSessionId: session.id,
      origin: 'session',
    },
  };
}
