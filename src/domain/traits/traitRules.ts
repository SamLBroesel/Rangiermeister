// Lokeigenschaften als ausführbare Regeln (docs/Lokeigenschaften.md, Phase 4). Alle digitalen
// Umsetzungen sind dort als Entwurf markiert; sie sind hier vorsichtig (im Zweifel strenger)
// umgesetzt und in der Oberfläche als Entwurf gekennzeichnet. Nicht anwendbare Regeln (z. B. ohne
// Lokschuppen auf der Anlage) werden übersprungen, ohne den Spieler zu bestrafen.
import type { GoalCondition } from '../shunting/goal';
import type { Network } from '../shunting/network';
import { noRule, type MoveRule } from '../shunting/rules';

export const traitRuleVersion = 'traits-1';

export type TraitRuleKind = 'move' | 'filter' | 'usage' | 'goal' | 'option' | 'info';

/** Wahlmöglichkeiten positiver Eigenschaften bei einem gewählten Auftrag. */
export type TraitOption =
  | 'flexibleCoupling'
  | 'redrawLocation'
  | 'swapSourceTarget'
  | 'replaceOrder'
  | 'assignLocations'
  | 'extraLocationChoice'
  | 'freeOrder'
  | 'repeatOrder';

export interface TraitEnvironment {
  network: Network;
  /** Standorte mit Funktion „Anschlussgleis“. */
  sidingIds: ReadonlySet<string>;
  /** Standorte mit Funktion „Lokschuppen“. */
  shedIds: readonly string[];
}

/** Was ein Auftragskandidat über die genannten Wagen weiß (Stand: Ausgangszustand). */
export interface CandidateFacts {
  wagonIds: readonly string[];
  positions: readonly { wagonId: string; index: number; count: number }[];
}

/** Einsatzstand einer Lok aus den abgeschlossenen Aufträgen des Betriebstags. */
export interface LocoUsage {
  completed: number;
  resting: boolean;
}

export interface TraitRule {
  traitId: string;
  kind: TraitRuleKind;
  /** Kurzbeschreibung der digitalen Umsetzung (Entwurf). */
  digital: string;
  notApplicable?: (env: TraitEnvironment) => string | null;
  orderFilter?: (facts: CandidateFacts) => string | null;
  moveRule?: (env: TraitEnvironment, facts: CandidateFacts) => MoveRule;
  extraGoal?: (env: TraitEnvironment, locoId: string) => GoalCondition | null;
  availability?: (usage: LocoUsage) => string | null;
  option?: TraitOption;
  /** Einsatz der Option: einmal je Auftrag oder einmal je Betriebstag. */
  optionScope?: 'order' | 'session';
}

const maxWagons = (limit: number): MoveRule => ({
  initial: '',
  next: (tag, { wagons }) => (wagons.length <= limit ? tag : null),
});

function isMiddle(position: { index: number; count: number }): boolean {
  return position.index > 0 && position.index < position.count - 1;
}

const rules: readonly TraitRule[] = [
  {
    traitId: 'trait-01',
    kind: 'option',
    option: 'flexibleCoupling',
    optionScope: 'order',
    digital:
      'Bei einem Einzeltransport einmal je Auftrag einen anderen Wagen aus demselben Gleis wählen; der neue Auftrag wird neu gelöst und geprüft.',
  },
  {
    traitId: 'trait-02',
    kind: 'option',
    option: 'redrawLocation',
    optionScope: 'order',
    digital:
      'Einmal je Auftrag Start- oder Zielstandort neu auslosen; es zählt nur ein lösbarer neuer Auftrag.',
  },
  {
    traitId: 'trait-03',
    kind: 'option',
    option: 'swapSourceTarget',
    optionScope: 'order',
    digital:
      'Einmal je Auftrag Start- und Zielstandort tauschen, wenn der getauschte Auftrag lösbar ist.',
  },
  {
    traitId: 'trait-04',
    kind: 'option',
    option: 'replaceOrder',
    optionScope: 'session',
    digital:
      'Einmal je Betriebstag den gewählten Auftrag durch einen neuen geprüften Auftrag ersetzen.',
  },
  {
    traitId: 'trait-05',
    kind: 'info',
    digital:
      'Im digitalen Modell dürfen Wagengruppen ohnehin jederzeit zusammengefasst werden; die Eigenschaft schränkt nichts ein.',
  },
  {
    traitId: 'trait-06',
    kind: 'option',
    option: 'repeatOrder',
    optionScope: 'session',
    digital:
      'Einmal je Betriebstag einen erledigten Auftrag erneut wählen, wenn er im aktuellen Zustand nicht erfüllt und lösbar ist.',
  },
  {
    traitId: 'trait-07',
    kind: 'option',
    option: 'assignLocations',
    optionScope: 'order',
    digital:
      'Die Standorte des Auftrags neu zuordnen (alle lösbaren Vertauschungen stehen zur Wahl).',
  },
  {
    traitId: 'trait-08',
    kind: 'option',
    option: 'extraLocationChoice',
    optionScope: 'order',
    digital:
      'Je Standort des Auftrags wird ein weiterer gezogen; aus den lösbaren Kombinationen wählen.',
  },
  {
    traitId: 'trait-09',
    kind: 'option',
    option: 'freeOrder',
    optionScope: 'order',
    digital:
      'Beim Umsortieren innerhalb eines Gleises (Reihenfolge umkehren) die Zielreihenfolge frei wählen; sie muss sich vom aktuellen Stand unterscheiden.',
  },
  {
    traitId: 'trait-10',
    kind: 'info',
    digital:
      'Es werden immer mindestens zwei geprüfte Angebote gezeigt, aus denen du eines wählst.',
  },
  {
    traitId: 'trait-11',
    kind: 'move',
    digital: 'Keine Fahrt mit mehr als zwei Wagen (geschoben und gezogen zusammen).',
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
    kind: 'filter',
    digital:
      'Keine Aufträge, die einen Wagen nennen, der weder vorderster noch hinterster seines Gleises ist.',
    orderFilter: (facts) =>
      facts.positions.some(isMiddle)
        ? 'Der Auftrag verlangt das Bewegen eines mittleren Wagens.'
        : null,
  },
  {
    traitId: 'trait-14',
    kind: 'move',
    digital:
      'Je Auftrag fährt die Lok höchstens ein Anschlussgleis an (Einfahrten zählen); sonst ist eine andere Lok nötig.',
    notApplicable: (env) =>
      env.sidingIds.size === 0
        ? 'Auf der Anlage ist kein Standort als Anschlussgleis markiert.'
        : null,
    moveRule: (env) =>
      env.sidingIds.size === 0
        ? noRule
        : {
            initial: '',
            next: (tag, { move }) => {
              const index = env.network.segmentIndex.get(move.toSegment);
              const location = index === undefined ? null : env.network.segments[index]?.locationId;
              if (!location || !env.sidingIds.has(location)) return tag;
              if (tag === '' || tag === location) return location;
              return null;
            },
          },
  },
  {
    traitId: 'trait-15',
    kind: 'move',
    digital:
      'Keine Fahrt mit genau einem Wagen; die Lok fährt allein oder mit mindestens zwei Wagen.',
    moveRule: () => ({
      initial: '',
      next: (tag, { wagons }) => (wagons.length === 1 ? null : tag),
    }),
  },
  {
    traitId: 'trait-16',
    kind: 'usage',
    digital: 'Nach zwei erledigten Aufträgen setzt die Lok den nächsten Auftrag aus.',
    availability: (usage) =>
      usage.resting ? 'Rangierpause: Die Lok setzt nach zwei Aufträgen einen Auftrag aus.' : null,
  },
  {
    traitId: 'trait-17',
    kind: 'usage',
    digital: 'Höchstens drei erledigte Aufträge je Betriebstag.',
    availability: (usage) =>
      usage.completed >= 3 ? 'Begrenzter Kraftstoff: drei Aufträge sind erreicht.' : null,
  },
  {
    traitId: 'trait-18',
    kind: 'filter',
    digital:
      'Nur Aufträge mit genau einem genannten Wagen; auch zwischendurch bewegt die Lok nur diesen Wagen.',
    orderFilter: (facts) =>
      facts.wagonIds.length === 1 ? null : 'Der Auftrag nennt mehr als einen Wagen.',
    moveRule: (_env, facts) => {
      const allowed = new Set(facts.wagonIds);
      return {
        initial: '',
        next: (tag, { wagons }) => (wagons.every((id) => allowed.has(id)) ? tag : null),
      };
    },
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

export interface LocoRuleSet {
  /** Grund, warum die Lok für diesen Auftrag nicht in Frage kommt; null = erlaubt. */
  blocked: string | null;
  moveRule: MoveRule;
  extraGoal: GoalCondition | null;
}

/** Regeln einer Lok mit ihrer Eigenschaft für einen konkreten Auftragskandidaten. */
export function locoRules(
  traitId: string | null,
  locoId: string,
  env: TraitEnvironment,
  facts: CandidateFacts,
  usage: LocoUsage,
): LocoRuleSet {
  const rule = traitId ? traitRule(traitId) : undefined;
  if (!rule || rule.notApplicable?.(env)) {
    return { blocked: null, moveRule: noRule, extraGoal: null };
  }
  const blocked = rule.availability?.(usage) ?? rule.orderFilter?.(facts) ?? null;
  return {
    blocked,
    moveRule: rule.moveRule?.(env, facts) ?? noRule,
    extraGoal: rule.extraGoal?.(env, locoId) ?? null,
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
