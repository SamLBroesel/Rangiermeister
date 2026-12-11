// Ansichtsmodell des Phase-0-Dummys. Bewusst vorläufig: Die verbindlichen Entitäten (docs/Datenmodell.md)
// mit UUID, Revision und Tombstones entstehen erst in Phase 1. Längen in mm, null = nicht vermessen.

export type Difficulty = 'Leicht' | 'Mittel' | 'Schwer';
export type TraitType = 'Positiv' | 'Negativ';
export type GameMode = 'solo' | 'alternating' | 'cooperative' | 'free' | 'scenario' | 'campaign';
export type EndCondition = 'free' | 'orderCount' | 'duration';

export interface Locomotive {
  id: string;
  templateId: string;
  name: string;
  operator: string;
  kind: string;
  image: string;
  measuredLengthMm: number | null;
  sound: boolean;
  smoke: boolean;
  light: boolean;
  available: boolean;
}

export interface Wagon {
  id: string;
  templateId: string;
  name: string;
  number: string;
  type: string;
  cargo: string;
  axles: 2 | 4;
  image: string;
  measuredLengthMm: number | null;
  available: boolean;
}

export interface Trait {
  id: string;
  name: string;
  type: TraitType;
  originalText: string;
  digitalDraft: string | null;
  implementationStatus: string;
}

export interface Location {
  id: string;
  name: string;
  image: string;
  capacityHint: number;
  lengthMm: number;
  role: 'siding' | 'interchange' | 'locomotive';
}

/** Wagenreihenfolge je Standort: Index 0 = vorderster Wagen (der Zufahrt am nächsten). */
export type Occupancy = Record<string, string[]>;

export interface SessionLocomotive {
  locomotiveId: string;
  traitId: string;
  completedOrders: number;
}

export interface OrderTemplate {
  category: string;
  text: string;
  preconditionA: string;
  preconditionB: string;
  result: string;
  difficulty: Difficulty;
  source: string;
}

export interface DemoOrder {
  id: string;
  number: number;
  family: string;
  text: string;
  difficulty: Difficulty;
  sourceLocationId: string;
  targetLocationId: string;
  wagonIds: string[];
  eligibleLocomotiveIds: string[];
  before: Occupancy;
  after: Occupancy;
  solutionSteps: string[];
}

export interface HistoryEntry {
  id: string;
  time: string;
  text: string;
  kind: 'order' | 'setup' | 'event' | 'correction';
}

export interface SessionSettings {
  mode: GameMode;
  players: string[];
  endCondition: EndCondition;
  endOrderCount: number;
  endDurationMinutes: number;
  eventsEnabled: boolean;
  enabledEvents: string[];
  locomotiveCount: number;
  axleRatio: number;
}

export interface DemoSession {
  id: string;
  layoutName: string;
  startedAt: string;
  settings: SessionSettings;
  locomotives: SessionLocomotive[];
  occupancy: Occupancy;
  locomotivePositions: Record<string, string>;
  dieRoll: number;
  completedOrders: number;
  activePlayerIndex: number;
  history: HistoryEntry[];
}
