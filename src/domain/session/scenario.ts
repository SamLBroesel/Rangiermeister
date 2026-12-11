// Szenarien und Kampagnen (Phase 6). Ein Szenario hat eine definierte Startlage und eine feste
// Folge von Aufträgen. Es entsteht aus einem gespielten Betriebstag: Startlage = bestätigte
// Aufstellung, Ziele = erledigte Aufträge. Beim Spielen wird jeder Schritt mit unverändertem Ziel
// aus dem dann aktuellen Zustand neu gelöst und geprüft; ungeprüfte Schritte werden nie angeboten.
// Eine Kampagne ist eine Folge von Szenarien; der Endzustand eines Kapitels wird nur nach
// ausdrücklicher Wahl übernommen (Kampagnenregeln: Entwurf).
import type { EntityMeta } from '../entity';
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
}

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
    },
  };
}

/**
 * Darf der Endzustand eines beendeten Kapitels als Startlage des Szenarios übernommen werden?
 * Gleiche Anlage (Inhalt) und gleiche Fahrzeuge sind Voraussetzung. null = ja, sonst Grund.
 */
export function takeoverProblem(previous: Session, scenario: Scenario): string | null {
  if (previous.status !== 'ended') return 'Das vorige Kapitel ist noch nicht beendet.';
  if (
    previous.layoutId !== scenario.layoutId ||
    JSON.stringify(previous.layout) !== JSON.stringify(scenario.layout)
  ) {
    return 'Das Szenario nutzt eine andere Anlage oder einen anderen Anlagenstand.';
  }
  const ids = (list: readonly { id: string }[]) =>
    list
      .map((entry) => entry.id)
      .sort()
      .join();
  if (ids(previous.vehicles) !== ids(scenario.vehicles)) {
    return 'Die Fahrzeuge des vorigen Kapitels stimmen nicht mit dem Szenario überein.';
  }
  return null;
}

/** Abgeschlossene Kapitel einer Kampagne: beendete Szenario-Betriebstage mit allen Schritten. */
export function completedChapters(campaignId: string, sessions: readonly Session[]): Session[] {
  return sessions
    .filter(
      (session) =>
        session.status === 'ended' &&
        session.scenario?.campaign?.campaignId === campaignId &&
        session.scenario.progress >= session.scenario.steps.length,
    )
    .sort((a, b) => (a.scenario?.campaign?.chapter ?? 0) - (b.scenario?.campaign?.chapter ?? 0));
}
