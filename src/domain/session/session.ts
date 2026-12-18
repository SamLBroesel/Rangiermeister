// Betriebstag (Session). Eine Partie friert Anlage, Fahrzeuge und Eigenschaften beim Anlegen ein;
// spätere Änderungen an den Stammdaten wirken nicht auf sie (docs/Datenmodell.md).
import type { EntityMeta } from '../entity';
import type { CouplingType, ImageRef, VehicleKind } from '../fleet/vehicle';
import type { Difficulty, OrderOffer } from '../shunting/order';
import type { LayoutContent } from '../track/layout';
import type { EventSettings, SessionEvent } from './events';
import type { EndCondition, GameMode } from './gameState';

export const sessionSchemaVersion = 1;

/** Eingefrorene Fahrzeugdaten; nur Fahrzeuge mit gemessener Länge nehmen teil. */
export interface SessionVehicle {
  id: string;
  kind: VehicleKind;
  name: string;
  number: string;
  operator: string;
  axles: number | null;
  /** Baujahr des Vorbilds; fehlt bei älteren Betriebstagen. */
  buildYear?: number | null;
  lengthMm: number;
  vehicleType: string;
  cargo: string;
  image: ImageRef;
  coupling: CouplingType;
  light: boolean;
  sound: boolean;
  smoke: boolean;
  /** Fehlt bei älteren Betriebstagen und Szenarien; immer über hasDigitalCoupling lesen. */
  digitalCoupling?: boolean;
}

export interface SessionTrait {
  id: string;
  name: string;
  type: string;
  originalText: string;
  /** Gültiger Regeltext (Durchgang 15.12.2026); fehlt bei älteren Betriebstagen. */
  text?: string;
}

/** Anzuzeigender Regeltext einer Eigenschaft. */
export function traitText(trait: Pick<SessionTrait, 'text' | 'originalText'>): string {
  return trait.text ?? trait.originalText;
}

/**
 * Fahrzeug an einem Standort; offsetMm = Abstand des zufahrtseitigen Fahrzeugendes von der Zufahrt.
 * slotId ist veraltet und leer (keine festen Stellplätze); maßgeblich sind Folge und Abstand.
 */
export interface Placement {
  vehicleId: string;
  locationId: string;
  slotId: string;
  offsetMm: number;
}

export interface SessionLocomotive {
  vehicleId: string;
  traitId: string;
}

export interface SetupSettings {
  locomotiveCount: number;
  /** Gewünschte Wagenzahl (7 + W10 oder ausdrücklich verringert). */
  wagonCount: number;
  /** Würfelergebnis 1–10, null bei direkt gewählter Wagenzahl. */
  dieRoll: number | null;
  /** Phase 5; fehlt bei älteren Betriebstagen (= frei). */
  endCondition?: EndCondition;
  /** Phase 6: Betriebsbedingungen (optional, standardmäßig aus). */
  events?: EventSettings;
  /** Zahl der Auftragsangebote, fest für den Betriebstag (fehlt bei älteren: 3). */
  offerCount?: number;
  /** Wahrscheinlichkeit in Prozent, dass eine Lok eine Eigenschaft erhält (fehlt: 100). */
  traitChance?: number;
  /** Eingeschaltete Eigenschaftsgruppen (fehlt: beide), z. B. für den Lokwechsel. */
  bonusTraits?: boolean;
  malusTraits?: boolean;
  /** Angebotene Schwierigkeiten, fest für den Betriebstag (fehlt oder leer: alle). */
  offerDifficulties?: Difficulty[];
}

export const defaultOfferCount = 3;
export const defaultTraitChance = 25;

export interface Setup {
  seed: number;
  locomotives: SessionLocomotive[];
  placements: Placement[];
  /** Veraltet (immer leer): früher Standorte mit geschlossenen Lücken. */
  compactedLocationIds: string[];
}

export type SessionStatus = 'setup' | 'active' | 'ended';

export interface Session extends EntityMeta {
  status: SessionStatus;
  /** Solo oder freier Betrieb (Phase 5); weitere Modi folgen. */
  mode: GameMode;
  layoutId: string;
  layoutName: string;
  layoutRevision: number;
  trackSystemId: string;
  layout: LayoutContent;
  vehicles: SessionVehicle[];
  traits: SessionTrait[];
  settings: SetupSettings;
  setup: Setup;
  /** Bestätigter Anlagenzustand (nach der Aufstellung zunächst gleich setup.placements). */
  placements: Placement[];
  /** Zählt bestätigte Zustandsänderungen; 0 = Aufstellung noch nicht bestätigt. */
  stateRevision: number;
  confirmedAt: string | null;
  endedAt: string | null;
  /** Phase 6: Spielernamen (abwechselnd, kooperativ). */
  players?: string[];
  /** Phase 6: Szenario mit fester Auftragsfolge. */
  scenario?: SessionScenario;
  /** Phase 6: vorgeschlagene, aktive und erledigte Ereignisse. */
  events?: SessionEvent[];
}

export interface ScenarioStep {
  text: string;
  /** Kleine Geschichte zu diesem Schritt (mitgelieferte und generierte Szenarien). */
  story?: string;
  /** Eingefrorener Auftrag; beim Spielen mit unverändertem Ziel neu gelöst und geprüft. */
  offer: OrderOffer;
}

export interface SessionScenario {
  scenarioId: string;
  name: string;
  steps: ScenarioStep[];
  /** Erledigte bzw. übersprungene Schritte. */
  progress: number;
  /** Übersprungene Schritte (ein Lauf mit übersprungenem Schritt bekommt keinen Ranglistenplatz). */
  skipped?: number;
  /** Einleitung und Abschluss der Geschichte. */
  intro?: string;
  outro?: string;
  /** Nur in Altdaten (Kampagnen, entfernt am 18.12.2026). */
  campaign?: { campaignId: string; name: string; chapter: number };
}

export type HistoryAction =
  | 'setupConfirmed'
  | 'sessionEnded'
  | 'setupDiscarded'
  | 'orderSelected'
  | 'orderDiscarded'
  | 'traitUsed'
  | 'orderCompleted'
  | 'orderAborted'
  | 'stateRecorded'
  | 'stateCorrected'
  | 'eventProposed'
  | 'eventConfirmed'
  | 'eventSkipped'
  | 'eventEnded'
  | 'scenarioStepSkipped'
  | 'scenarioFinished'
  | 'scenarioPrepared';

export interface HistoryEntry {
  id: string;
  sessionId: string;
  sequence: number;
  action: HistoryAction;
  stateRevision: number;
  at: string;
  summary: string;
  /** Phase 7: beim Abgleich in eine Konfliktkopie verschoben. */
  deleted?: boolean;
}

export const standardWagonBase = 7;
export const defaultLocomotiveCount = 3;
