// Szenariobeschreibung für mitgelieferte und generierte Szenarien (docs/Szenarien.md): kleine
// Geschichte mit Startlage und aufeinander aufbauenden Zielen. Die Ziele sind fachlich formuliert
// (welcher Wagen wohin); die Auftragsparameter (Herkunft, Position) leitet resolveStepParams aus
// dem Zustand vor dem jeweiligen Schritt ab. Ob die Kette lösbar ist, prüft
// generator/scenarioCompile.ts mit dem Solver – ungeprüfte Szenarien werden nie gespeichert.
import { z } from 'zod';
import { difficultyOf, type Difficulty, type OrderParams, type Side } from '../shunting/order';

const side = z.enum(['front', 'back']);
const id = z.string().min(1);

export const stepGoalSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('single'), wagon: id, target: id, side }),
  z.object({
    kind: z.literal('group'),
    wagons: z.array(id).min(2).max(4),
    target: id,
    targetSide: side,
  }),
  z.object({ kind: z.literal('swap'), firstWagon: id, secondWagon: id, side }),
  z.object({ kind: z.literal('reverse'), location: id }),
  z.object({ kind: z.literal('clear'), location: id }),
  z.object({ kind: z.literal('collect'), wagons: z.array(id).min(2).max(4), target: id }),
  z.object({
    kind: z.literal('train'),
    wagons: z.array(id).min(2).max(5),
    target: id,
    anyOrder: z.boolean().optional(),
  }),
  z.object({ kind: z.literal('type'), vehicleType: z.string().min(1), target: id }),
]);

export type StepGoal = z.infer<typeof stepGoalSchema>;

export const scenarioDefinitionSchema = z.object({
  title: z.string().min(1).max(80),
  intro: z.string().min(1).max(1200),
  outro: z.string().max(800),
  /** Loks des Szenarios (Fahrzeug-IDs); sie stehen auch in der Startlage. */
  locomotives: z.array(id).min(1).max(3),
  /** Startlage je Standort, Folge ab der Zufahrt (Loks und Wagen). */
  start: z.array(z.object({ locationId: id, vehicleIds: z.array(id) })),
  steps: z
    .array(z.object({ story: z.string().min(1).max(600), goal: stepGoalSchema }))
    .min(1)
    .max(12),
});

export type ScenarioDefinition = z.infer<typeof scenarioDefinitionSchema>;

export type Resolved = { ok: true; params: OrderParams } | { ok: false; reason: string };

export interface ResolveContext {
  /** Wagenfolge je Standort ab der Zufahrt (nur Standorte mit Wagen erlaubt). */
  sequences: ReadonlyMap<string, readonly string[]>;
  /** Standorte, die als Ziel für Wagen taugen. */
  wagonLocationIds: readonly string[];
  vehicleType: (wagonId: string) => string | undefined;
  name: (id: string) => string;
}

/** Fachliches Schrittziel → Auftragsparameter im Zustand vor dem Schritt. */
export function resolveStepParams(goal: StepGoal, context: ResolveContext): Resolved {
  const located = new Map<string, string>();
  for (const [locationId, wagons] of context.sequences) {
    for (const wagon of wagons) located.set(wagon, locationId);
  }
  const fail = (reason: string): Resolved => ({ ok: false, reason });
  const where = (wagon: string) => located.get(wagon);
  const target = (locationId: string): string | null =>
    context.wagonLocationIds.includes(locationId)
      ? null
      : `${context.name(locationId)} ist kein Standort für Wagen.`;
  const missing = (wagons: readonly string[]) =>
    wagons.filter((wagon) => !where(wagon)).map((wagon) => context.name(wagon));
  switch (goal.kind) {
    case 'single': {
      const problem = target(goal.target);
      if (problem) return fail(problem);
      const source = where(goal.wagon);
      if (!source) return fail(`${context.name(goal.wagon)} steht in keinem Standort.`);
      if (source === goal.target) {
        return fail(`${context.name(goal.wagon)} steht bereits in ${context.name(goal.target)}.`);
      }
      const sequence = context.sequences.get(source) ?? [];
      return {
        ok: true,
        params: {
          family: 'single',
          source,
          index: sequence.indexOf(goal.wagon),
          count: sequence.length,
          wagon: goal.wagon,
          target: goal.target,
          side: goal.side,
        },
      };
    }
    case 'group': {
      const problem = target(goal.target) ?? lost(missing(goal.wagons));
      if (problem) return fail(problem);
      const sources = new Set(goal.wagons.map((wagon) => where(wagon)));
      const [source] = [...sources];
      if (sources.size !== 1 || !source) {
        return fail('Die Wagen einer Gruppe müssen zusammen in einem Standort stehen.');
      }
      if (source === goal.target) return fail('Herkunft und Ziel der Gruppe sind gleich.');
      const sequence = context.sequences.get(source) ?? [];
      const front = sequence.slice(0, goal.wagons.length);
      const back = sequence.slice(sequence.length - goal.wagons.length);
      const groupSide: Side | null = same(front, goal.wagons)
        ? 'front'
        : same(back, goal.wagons)
          ? 'back'
          : null;
      if (!groupSide) {
        return fail(
          `Die Gruppe steht in ${context.name(source)} nicht geschlossen an einem Ende in dieser Reihenfolge.`,
        );
      }
      return {
        ok: true,
        params: {
          family: 'group',
          source,
          side: groupSide,
          wagons: [...goal.wagons],
          target: goal.target,
          targetSide: goal.targetSide,
        },
      };
    }
    case 'swap': {
      const first = where(goal.firstWagon);
      const second = where(goal.secondWagon);
      if (!first || !second) return fail(lost(missing([goal.firstWagon, goal.secondWagon])) ?? '');
      if (first === second)
        return fail('Für einen Tausch müssen die Wagen in verschiedenen Standorten stehen.');
      const problem = target(first) ?? target(second);
      if (problem) return fail(problem);
      const end = (location: string) => {
        const sequence = context.sequences.get(location) ?? [];
        return goal.side === 'front' ? sequence[0] : sequence.at(-1);
      };
      if (end(first) !== goal.firstWagon || end(second) !== goal.secondWagon) {
        return fail(
          `Für den Tausch müssen beide Wagen ${goal.side === 'front' ? 'vorn (an der Zufahrt)' : 'hinten'} in ihrem Standort stehen.`,
        );
      }
      return {
        ok: true,
        params: {
          family: 'swap',
          first,
          second,
          side: goal.side,
          firstWagon: goal.firstWagon,
          secondWagon: goal.secondWagon,
        },
      };
    }
    case 'reverse': {
      const problem = target(goal.location);
      if (problem) return fail(problem);
      const wagons = [...(context.sequences.get(goal.location) ?? [])];
      if (wagons.length < 2) {
        return fail(`In ${context.name(goal.location)} stehen weniger als zwei Wagen.`);
      }
      return { ok: true, params: { family: 'reverse', location: goal.location, wagons } };
    }
    case 'clear': {
      const wagons = [...(context.sequences.get(goal.location) ?? [])];
      if (wagons.length === 0) return fail(`${context.name(goal.location)} ist bereits frei.`);
      return { ok: true, params: { family: 'clear', location: goal.location, wagons } };
    }
    case 'collect': {
      const problem = target(goal.target) ?? lost(missing(goal.wagons));
      if (problem) return fail(problem);
      const items = goal.wagons.map((wagon) => ({ wagon, source: where(wagon) ?? '' }));
      if (items.every((item) => item.source === goal.target)) {
        return fail(`Die Wagen stehen bereits alle in ${context.name(goal.target)}.`);
      }
      return { ok: true, params: { family: 'collect', target: goal.target, items } };
    }
    case 'train': {
      const problem = target(goal.target) ?? lost(missing(goal.wagons));
      if (problem) return fail(problem);
      return {
        ok: true,
        params: {
          family: 'train',
          target: goal.target,
          wagons: [...goal.wagons],
          ...(goal.anyOrder ? { anyOrder: true } : {}),
        },
      };
    }
    case 'type': {
      const problem = target(goal.target);
      if (problem) return fail(problem);
      const wagons = [...located.keys()].filter(
        (wagon) => context.vehicleType(wagon)?.trim() === goal.vehicleType.trim(),
      );
      if (wagons.length < 2) {
        return fail(`Es gibt weniger als zwei Wagen der Bauart „${goal.vehicleType}“.`);
      }
      return {
        ok: true,
        params: { family: 'type', target: goal.target, vehicleType: goal.vehicleType, wagons },
      };
    }
  }
}

function same(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function lost(names: readonly string[]): string | null {
  return names.length === 0 ? null : `Nicht in einem Standort: ${names.join(', ')}.`;
}

/**
 * Schwierigkeit eines Szenarios aus den Fahrten der Musterlösungen: Grenzen wie bei einem
 * Auftrag, angewandt auf die mittlere Fahrtenzahl je Schritt (Entwurf).
 */
export function scenarioDifficulty(movesPerStep: readonly number[]): Difficulty {
  if (movesPerStep.length === 0) return 'easy';
  const total = movesPerStep.reduce((sum, moves) => sum + moves, 0);
  return difficultyOf(Math.round(total / movesPerStep.length));
}

/**
 * Geschätzte Spieldauer in Minuten (Entwurf, Messung 14.12.2026: 6 Fahrten in rund 5 Minuten):
 * je Fahrt etwa 1 Minute real rangieren und je Auftrag 2 Minuten für Lesen, Lokwahl und
 * Bestätigen; auf 5 Minuten aufgerundet.
 */
export function estimatedMinutes(movesPerStep: readonly number[]): number {
  const total = movesPerStep.reduce((sum, moves) => sum + moves, 0);
  const minutes = total + movesPerStep.length * 2;
  return Math.max(5, Math.ceil(minutes / 5) * 5);
}

export type DurationChoice = 'short' | 'medium' | 'long';

export const durationChoices: Record<
  DurationChoice,
  { label: string; minutes: number; steps: [number, number] }
> = {
  short: { label: 'Kurz (ca. 15 Min.)', minutes: 15, steps: [2, 4] },
  medium: { label: 'Mittel (ca. 30 Min.)', minutes: 30, steps: [4, 6] },
  long: { label: 'Lang (ca. 60 Min.)', minutes: 60, steps: [6, 10] },
};
