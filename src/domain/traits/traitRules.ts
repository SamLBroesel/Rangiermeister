// Lokeigenschaften als ausführbare Regeln (docs/Lokeigenschaften.md, Entscheidungen des Anwenders
// ab 15.12.2026). Positive Eigenschaften sind freiwillige Optionen (Knopf an der Lok); nur negative
// Eigenschaften können eine Lok für einen Auftrag ausschließen, und auch sie sollen Aufträge
// möglichst nur aufwendiger machen. Nicht anwendbare Regeln (z. B. ohne Lokschuppen) bleiben
// wirkungslos.
import type { GoalCondition } from '../shunting/goal';
import type { Network } from '../shunting/network';
import type { OrderParams } from '../shunting/order';
import { noRule, type MoveRule } from '../shunting/rules';

export const traitRuleVersion = 'traits-2';

export type TraitRuleKind = 'move' | 'filter' | 'usage' | 'goal' | 'option';

/** Wahlmöglichkeiten positiver Eigenschaften. */
export type TraitOption =
  | 'flexibleCoupling'
  | 'redrawLocation'
  | 'swapSourceTarget'
  | 'replaceOrder'
  | 'freeTrainOrder'
  | 'repeatOrder'
  | 'assignLocations'
  | 'extraLocationChoice'
  | 'freeOrder'
  | 'redrawOffers';

export interface TraitEnvironment {
  network: Network;
  /** Standorte mit Funktion „Anschlussgleis“ (für Eigenschaften derzeit ohne Bedeutung). */
  sidingIds: ReadonlySet<string>;
  /** Standorte mit Funktion „Lokschuppen“. */
  shedIds: readonly string[];
}

/** Was ein Auftragskandidat über die genannten Wagen weiß (Stand: Ausgangszustand). */
export interface CandidateFacts {
  wagonIds: readonly string[];
  positions: readonly { wagonId: string; index: number; count: number }[];
  /** Standort je genanntem Wagen zu Beginn ('' = auf einem Gleis ohne Standort). */
  originIds?: readonly string[];
}

/** Einsatzstand einer Lok aus den abgeschlossenen Aufträgen des Betriebstags. */
export interface LocoUsage {
  completed: number;
  resting: boolean;
}

export interface TraitRule {
  traitId: string;
  kind: TraitRuleKind;
  /** Kurzbeschreibung der digitalen Umsetzung. */
  digital: string;
  notApplicable?: (env: TraitEnvironment) => string | null;
  orderFilter?: (facts: CandidateFacts) => string | null;
  moveRule?: (env: TraitEnvironment, facts: CandidateFacts) => MoveRule;
  extraGoal?: (env: TraitEnvironment, locoId: string) => GoalCondition | null;
  availability?: (usage: LocoUsage) => string | null;
  option?: TraitOption;
  /** Einsatz der Option: einmal je Auftrag oder einmal je Betriebstag. */
  optionScope?: 'order' | 'session';
  /** Wo der Knopf an der Lok erscheint: beim gewählten Auftrag oder auf der Angebotsseite. */
  optionPage?: 'order' | 'offers';
  /** Nur bei passenden Aufträgen anbieten (Option beim gewählten Auftrag). */
  optionApplies?: (params: OrderParams) => boolean;
}

const maxWagons = (limit: number): MoveRule => ({
  initial: '',
  next: (tag, { wagons }) => (wagons.length <= limit ? tag : null),
});

/** Genannte Wagen, deren Herkunftsgleis feststeht (Flexible Kupplung). */
export function namedWagons(params: OrderParams): string[] {
  switch (params.family) {
    case 'single':
      return [params.wagon];
    case 'group':
    case 'train':
      return params.wagons;
    case 'swap':
      return [params.firstWagon, params.secondWagon];
    case 'collect':
      return params.items.map((item) => item.wagon);
    case 'reverse':
    case 'clear':
    case 'type':
      return [];
  }
}

const rules: readonly TraitRule[] = [
  {
    traitId: 'trait-01',
    kind: 'option',
    option: 'flexibleCoupling',
    optionScope: 'order',
    optionPage: 'order',
    optionApplies: (params) => namedWagons(params).length > 0,
    digital:
      'Knopf an der Lok: Für einen genannten Wagen wird zufällig ein anderer Wagen aus seinem Gleis gezogen (nur lösbare Aufträge). Einmal je Auftrag.',
  },
  {
    traitId: 'trait-02',
    kind: 'option',
    option: 'redrawLocation',
    optionScope: 'order',
    optionPage: 'order',
    digital:
      'Knopf an der Lok: Ein Standort des Auftrags wird gegen einen zufällig gezogenen anderen ersetzt (gewichtet nach Stellplätzen, nur lösbare). Einmal je Auftrag.',
  },
  {
    traitId: 'trait-03',
    kind: 'option',
    option: 'swapSourceTarget',
    optionScope: 'order',
    optionPage: 'order',
    optionApplies: (params) => params.family === 'single' || params.family === 'group',
    digital:
      'Knopf an der Lok: Start- und Zielstandort tauschen (Einzel- und Gruppentransport). Einmal je Auftrag.',
  },
  {
    traitId: 'trait-04',
    kind: 'option',
    option: 'replaceOrder',
    optionScope: 'session',
    optionPage: 'order',
    digital:
      'Knopf an der Lok: Der Auftrag wird gegen einen komplett neuen, mit dieser Lok lösbaren Auftrag beliebiger Schwierigkeit getauscht. Einmal je Betriebstag.',
  },
  {
    traitId: 'trait-05',
    kind: 'option',
    option: 'freeTrainOrder',
    optionScope: 'order',
    optionPage: 'order',
    optionApplies: (params) => params.family === 'train' && !params.anyOrder,
    digital:
      'Knopf an der Lok: Bei der Zugbildung genügt jede Reihenfolge der genannten Wagen. Einmal je Auftrag.',
  },
  {
    traitId: 'trait-06',
    kind: 'option',
    option: 'repeatOrder',
    optionScope: 'session',
    optionPage: 'offers',
    digital:
      'Knopf an der Lok (Angebotsseite): Ein erledigter Auftrag wird mit denselben Standorten neu aufgebaut und mit dieser Lok übernommen. Einmal je Betriebstag.',
  },
  {
    traitId: 'trait-07',
    kind: 'option',
    option: 'assignLocations',
    optionScope: 'order',
    optionPage: 'order',
    optionApplies: (params) =>
      params.family === 'single' || params.family === 'group' || params.family === 'collect',
    digital:
      'Knopf an der Lok: Aus allen lösbaren Zuordnungen der Standorte zu ihren Rollen wählen (Einzel, Gruppe, Sammeln). Einmal je Auftrag.',
  },
  {
    traitId: 'trait-08',
    kind: 'option',
    option: 'extraLocationChoice',
    optionScope: 'session',
    optionPage: 'order',
    digital:
      'Knopf an der Lok: Je Standort wird eine Alternative gezogen; je Standort aus beiden wählen, unlösbare Kombinationen sind gesperrt. Einmal je Betriebstag.',
  },
  {
    traitId: 'trait-09',
    kind: 'option',
    option: 'freeOrder',
    optionScope: 'order',
    optionPage: 'order',
    optionApplies: (params) => params.family === 'reverse' && !params.anyOrder,
    digital:
      'Knopf an der Lok: Beim Umsortieren innerhalb eines Gleises genügt jede Reihenfolge, die sich vom Ausgang unterscheidet. Einmal je Auftrag.',
  },
  {
    traitId: 'trait-10',
    kind: 'option',
    option: 'redrawOffers',
    optionScope: 'session',
    optionPage: 'offers',
    digital:
      'Knopf an der Lok (Angebotsseite): Alle Angebote werden verworfen und neu gezogen, nur mit dieser Lok lösbare; eines davon wird mit ihr übernommen. Einmal je Betriebstag.',
  },
  {
    traitId: 'trait-11',
    kind: 'move',
    digital:
      'Keine Fahrt mit mehr als zwei Wagen (geschoben und gezogen zusammen); bloßes Ankuppeln zählt nicht.',
    moveRule: () => maxWagons(2),
  },
  {
    traitId: 'trait-12',
    kind: 'goal',
    digital: 'Am Ende jedes Auftrags mit dieser Lok muss sie in einem Lokschuppen stehen.',
    notApplicable: (env) =>
      env.shedIds.length === 0
        ? 'Auf der Anlage ist kein Standort als Lokschuppen markiert.'
        : null,
    extraGoal: (env, locoId) =>
      env.shedIds.length === 0
        ? null
        : { kind: 'vehicleIn', vehicleId: locoId, locationIds: [...env.shedIds] },
  },
  {
    traitId: 'trait-13',
    kind: 'move',
    digital:
      'Die Lok trennt keine Gruppe in der Mitte: Sie nimmt einen Wagen oder die ganze Gruppe und lässt einen oder alle stehen.',
    moveRule: () => ({
      initial: '',
      next: (tag, { move, pullable }) =>
        move.pulled === 0 ||
        move.pulled === 1 ||
        move.pulled === pullable ||
        move.pulled === pullable - 1
          ? tag
          : null,
    }),
  },
  {
    traitId: 'trait-14',
    kind: 'filter',
    digital:
      'Kommen die geforderten Wagen zu Beginn aus mehr als einem Standort, ist die Lok ungeeignet. Hilfsfahrten sind frei.',
    orderFilter: (facts) =>
      new Set(facts.originIds ?? []).size > 1
        ? 'Die Wagen des Auftrags stammen aus mehr als einem Gleis.'
        : null,
  },
  {
    traitId: 'trait-15',
    kind: 'move',
    digital:
      'Keine Fahrt mit genau einem Wagen; die Lok fährt allein oder mit mindestens zwei Wagen (Begleitwagen erlaubt).',
    moveRule: () => ({
      initial: '',
      next: (tag, { wagons }) => (wagons.length === 1 ? null : tag),
    }),
  },
  {
    traitId: 'trait-16',
    kind: 'usage',
    digital:
      'Nach zwei erledigten Aufträgen setzt die Lok aus, bis eine andere Lok einen Auftrag erledigt hat.',
    availability: (usage) =>
      usage.resting
        ? 'Die Lok hat zwei Aufträge nacheinander ausgeführt und macht Rangierpause, bis ein Auftrag mit einer anderen Lok erledigt ist.'
        : null,
  },
  {
    traitId: 'trait-17',
    kind: 'usage',
    digital: 'Höchstens drei erledigte Aufträge je Betriebstag.',
    availability: (usage) =>
      usage.completed >= 3
        ? 'Die Lok hat schon drei Aufträge ausgeführt und ist nicht mehr einsatzbereit (Begrenzter Kraftstoff).'
        : null,
  },
  {
    traitId: 'trait-18',
    kind: 'filter',
    digital:
      'Nur Aufträge, bei denen genau ein Wagen ans Ziel muss; Hilfsfahrten mit anderen Wagen sind erlaubt.',
    orderFilter: (facts) =>
      facts.wagonIds.length === 1 ? null : 'Der Auftrag verlangt mehr als einen Wagen.',
  },
  {
    traitId: 'trait-19',
    kind: 'move',
    digital: 'Keine Fahrt mit mehr als einem Wagen.',
    moveRule: () => maxWagons(1),
  },
];

const byId = new Map(rules.map((rule) => [rule.traitId, rule]));

export function traitRule(traitId: string): TraitRule | undefined {
  return byId.get(traitId);
}

export const allTraitRules = rules;

/**
 * Einsatzstand aus der Reihenfolge der abgeschlossenen Aufträge (Lok-ID je Auftrag).
 * Rangierpause: nach zwei eigenen Aufträgen ruht die Lok, bis ein Auftrag mit einer anderen Lok
 * abgeschlossen ist; danach beginnt die Zählung neu.
 */
export function locoUsage(completedLocoIds: readonly string[], locoId: string): LocoUsage {
  let completed = 0;
  let streak = 0;
  let resting = false;
  for (const id of completedLocoIds) {
    if (id === locoId) {
      completed += 1;
      streak += 1;
      if (streak === 2) {
        resting = true;
        streak = 0;
      }
    } else if (resting) {
      resting = false;
    }
  }
  return { completed, resting };
}

/**
 * Einsatzgrenzen (Rangierpause, Begrenzter Kraftstoff) je Lok. Ist eine Lok gesperrt, aber keine
 * andere Lok frei einsetzbar, entfällt die Sperre (lifted: kein Festhängen, nur ein Hinweis).
 */
export function usageLimits(
  locomotives: readonly { vehicleId: string; traitId: string }[],
  completedLocoIds: readonly string[],
): Map<string, { reason: string; lifted: boolean }> {
  const raw = new Map<string, string>();
  for (const entry of locomotives) {
    const reason = traitRule(entry.traitId)?.availability?.(
      locoUsage(completedLocoIds, entry.vehicleId),
    );
    if (reason) raw.set(entry.vehicleId, reason);
  }
  const result = new Map<string, { reason: string; lifted: boolean }>();
  for (const [locoId, reason] of raw) {
    const othersFree = locomotives.some(
      (entry) => entry.vehicleId !== locoId && !raw.has(entry.vehicleId),
    );
    result.set(locoId, { reason, lifted: !othersFree });
  }
  return result;
}

export interface LocoRuleSet {
  /** Grund, warum die Lok für diesen Auftrag nicht in Frage kommt; null = erlaubt. */
  blocked: string | null;
  moveRule: MoveRule;
  extraGoal: GoalCondition | null;
  /** true, wenn eine Fahrtbeschränkung gilt (zweiter Rechenlauf mit größerem Budget). */
  restricted: boolean;
}

/**
 * Regeln einer Lok mit ihrer Eigenschaft für einen konkreten Auftragskandidaten. usageLifted:
 * Die Einsatzgrenze entfällt, weil keine andere Lok einsetzbar ist.
 */
export function locoRules(
  traitId: string | null,
  locoId: string,
  env: TraitEnvironment,
  facts: CandidateFacts,
  usage: LocoUsage,
  usageLifted = false,
): LocoRuleSet {
  const rule = traitId ? traitRule(traitId) : undefined;
  if (!rule || rule.notApplicable?.(env)) {
    return { blocked: null, moveRule: noRule, extraGoal: null, restricted: false };
  }
  const usageBlock = usageLifted ? null : (rule.availability?.(usage) ?? null);
  return {
    blocked: usageBlock ?? rule.orderFilter?.(facts) ?? null,
    moveRule: rule.moveRule?.(env, facts) ?? noRule,
    extraGoal: rule.extraGoal?.(env, locoId) ?? null,
    restricted: rule.moveRule !== undefined,
  };
}

/** Umgebung für die Regeln aus der Anlage. */
export function traitEnvironment(
  network: Network,
  allLocations: readonly { id: string; purpose?: 'siding' | 'engineShed'; closed?: boolean }[],
): TraitEnvironment {
  // Abgewählte Standorte zählen weder als Anschlussgleis noch als Lokschuppen.
  const locations = allLocations.filter((l) => !l.closed);
  return {
    network,
    sidingIds: new Set(locations.filter((l) => l.purpose === 'siding').map((l) => l.id)),
    shedIds: locations.filter((l) => l.purpose === 'engineShed').map((l) => l.id),
  };
}
