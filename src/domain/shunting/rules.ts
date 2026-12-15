// Fahrregeln: zusätzliche Bedingungen an Fahrten (z. B. aus Lokeigenschaften). Eine Regel kann
// eine kleine Marke mitführen (etwa bereits angefahrene Anschlussgleise); die Marke ist Teil des
// Suchzustands, damit Vollständigkeit und Kürzeste-Aussagen des Solvers gültig bleiben.
import type { Move } from './state';

export interface MoveContext {
  move: Move;
  /** Bewegte Wagen (geschoben und gezogen). */
  wagons: readonly string[];
  /** Zahl der Wagen hinter der Lok, die sie hätte ziehen können (zusammenhängende Gruppe). */
  pullable: number;
}

export interface MoveRule {
  initial: string;
  /** Marke nach der Fahrt oder null, wenn die Fahrt verboten ist. */
  next: (tag: string, context: MoveContext) => string | null;
}

export const noRule: MoveRule = { initial: '', next: (tag) => tag };

const separator = '\u0001';

/** Mehrere Regeln gleichzeitig; die Marken werden getrennt geführt. */
export function combineRules(rules: readonly MoveRule[]): MoveRule {
  if (rules.length === 0) return noRule;
  if (rules.length === 1) return rules[0] ?? noRule;
  return {
    initial: rules.map((rule) => rule.initial).join(separator),
    next: (tag, context) => {
      const parts = tag.split(separator);
      const result: string[] = [];
      for (const [index, rule] of rules.entries()) {
        const next = rule.next(parts[index] ?? rule.initial, context);
        if (next === null) return null;
        result.push(next);
      }
      return result.join(separator);
    },
  };
}
