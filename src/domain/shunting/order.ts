// Auftrag als strukturierte Daten (docs/Auftragsgenerator.md „Vertrag“). Der Text wird erst aus
// diesen Daten erzeugt (generator/orderText.ts).
import type { Goal } from './goal';
import type { Move } from './state';

export type OrderFamily =
  'single' | 'group' | 'swap' | 'reverse' | 'clear' | 'collect' | 'train' | 'type';

export const orderFamilyLabels: Record<OrderFamily, string> = {
  single: 'Einzeltransport',
  group: 'Gruppentransport',
  swap: 'Tausch',
  reverse: 'Reihenfolge umkehren',
  clear: 'Freiräumen',
  collect: 'Sammeln',
  train: 'Zugbildung',
  type: 'Bauart sammeln',
};

export type Difficulty = 'easy' | 'medium' | 'hard';

export const difficultyLabels: Record<Difficulty, string> = {
  easy: 'Leicht',
  medium: 'Mittel',
  hard: 'Schwer',
};

/** Entwurf (docs/Auftragsgenerator.md): bis 4 Fahrten leicht, 5–10 mittel, darüber schwer. */
export function difficultyOf(moveCount: number): Difficulty {
  if (moveCount <= 4) return 'easy';
  if (moveCount <= 10) return 'medium';
  return 'hard';
}

export type Side = 'front' | 'back';

/** Parameter für den Text; Positionen sind 0-basiert ab der Zufahrt zum Zeitpunkt des Angebots. */
export type OrderParams =
  | {
      family: 'single';
      source: string;
      index: number;
      count: number;
      wagon: string;
      target: string;
      side: Side;
    }
  | {
      family: 'group';
      source: string;
      side: Side;
      wagons: string[];
      target: string;
      targetSide: Side;
    }
  | {
      family: 'swap';
      first: string;
      second: string;
      side: Side;
      firstWagon: string;
      secondWagon: string;
    }
  /**
   * Reihenfolge umkehren. anyOrder (Umsetzprofi): jede andere Reihenfolge als zu Beginn genügt;
   * targetOrder stammt aus älteren Betriebstagen (feste andere Zielreihenfolge).
   */
  | {
      family: 'reverse';
      location: string;
      wagons: string[];
      anyOrder?: boolean;
      targetOrder?: string[];
    }
  | { family: 'clear'; location: string; wagons: string[] }
  | { family: 'collect'; target: string; items: { wagon: string; source: string }[] }
  /** Zugbildung; anyOrder (Zugbildner): Reihenfolge der Wagen beliebig. */
  | { family: 'train'; target: string; wagons: string[]; anyOrder?: boolean }
  | { family: 'type'; target: string; vehicleType: string; wagons: string[] };

export interface OrderSolution {
  locoId: string;
  moves: Move[];
  /** true nur, wenn die Breitensuche die kürzeste Lösung im Modell nachgewiesen hat. */
  optimal: boolean;
  /** Ziel für diese Lok (Grundziel plus Zusatzziel aus der Lokeigenschaft, z. B. Ölverlust). */
  goal: Goal;
}

/** Herkunft einer Auftragsvariante aus einer positiven Lokeigenschaft. */
export interface OrderDerivation {
  fromOfferId: string;
  traitId: string;
  option: string;
}

export interface OrderOffer {
  id: string;
  family: OrderFamily;
  params: OrderParams;
  text: string;
  goal: Goal;
  /** Wagen, die der Auftrag benennt (für Bilder in der Ansicht). */
  wagonIds: string[];
  sourceLocationIds: string[];
  targetLocationIds: string[];
  /** Loks, mit denen der Auftrag unter ihren Eigenschaften allein lösbar ist. */
  eligibleLocoIds: string[];
  /** Nachgewiesene Lösung je geeigneter Lok (Musterlösung). */
  solutions: Record<string, OrderSolution>;
  /** Kürzeste der Lösungen; bestimmt die Schwierigkeit. */
  solution: OrderSolution;
  /** Nicht geeignete Loks mit Grund. */
  ineligible: { locoId: string; reason: string }[];
  derivedFrom?: OrderDerivation;
  difficulty: Difficulty;
  sourceRevision: number;
  seed: number;
  generatorVersion: string;
  solverVersion: string;
  traitRuleVersion: string;
}
