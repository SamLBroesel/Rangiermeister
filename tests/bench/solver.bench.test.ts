// Messskript für den Solver (Arbeitspaket „Schnellere Suche“). Läuft nur mit SOLVER_BENCH=1,
// nicht im normalen Testlauf:  SOLVER_BENCH=1 SOLVER_BENCH_OUT=<datei.md> npx vitest run tests/bench
// Gemessen werden (1) die ersten Kandidaten des Generators je Auftragsart mit festem Knotenbudget
// (deterministisch, ohne Zeitgrenze) und (2) der Generator mit Standardbudget (Zeit, Angebote).
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/meine-rangieranlage.json';
import type {
  Placement,
  SessionLocomotive,
  SessionVehicle,
} from '../../src/domain/session/session';
import { createRng } from '../../src/domain/random';
import { goalSatisfied } from '../../src/domain/shunting/goal';
import type { LayoutContent } from '../../src/domain/track/layout';
import {
  candidateFromParams,
  createContext,
  enumerateParams,
  generateOrders,
  interleaveFamilies,
  type OrderContextInput,
} from '../../src/generator/orders';
import { replay } from '../../src/solver/replay';
import { solve, type SolveBudget } from '../../src/solver/solver';
import { requireTrackSystem } from '../../src/library/trackSystems';
import { shuntingLayout } from '../fixtures/shuntingLayout';
import { system as testSystem, vehicle } from '../fixtures/setupLayout';

const enabled = !!process.env.SOLVER_BENCH;
const out = process.env.SOLVER_BENCH_OUT;
const lines: string[] = [];
const log = (line: string) => lines.push(line);

interface Scenario {
  name: string;
  input: OrderContextInput;
  candidates: number;
  maxNodes: number;
}

function realLayout(): OrderContextInput {
  return {
    content: fixture.layout as unknown as LayoutContent,
    system: requireTrackSystem('maerklin-c'),
    vehicles: fixture.vehicles as unknown as SessionVehicle[],
    locomotives: fixture.locomotives as SessionLocomotive[],
    placements: fixture.placements as Placement[],
    stateRevision: 1,
  };
}

function testLayout(headshunt: number, tracks: number, wagons: number): OrderContextInput {
  const content = shuntingLayout(headshunt, tracks).content;
  const vehicles = [
    vehicle('L', 'locomotive', 110),
    ...Array.from({ length: wagons }, (_, i) => vehicle(`W${i + 1}`, 'wagon', 100)),
  ];
  const placements: Placement[] = [
    { vehicleId: 'L', locationId: 'G1', slotId: '', offsetMm: 0 },
    ...vehicles.slice(1).map((v, i) => ({
      vehicleId: v.id,
      locationId: i % 2 === 0 ? 'G1' : 'G2',
      slotId: '',
      offsetMm: i % 2 === 0 ? 110 + (i / 2) * 100 : ((i - 1) / 2) * 100,
    })),
  ];
  return {
    content,
    system: testSystem,
    vehicles,
    locomotives: [{ vehicleId: 'L', traitId: '' }],
    placements,
    stateRevision: 1,
  };
}

/** Ausgang = Verhalten bis 15.12.2026 (Breitensuche 30 %, dann Bestensuche Fahrten + 2 × Fehlstand). */
const configurations: [string, Partial<SolveBudget>][] = [
  ['Ausgang', { breadthShare: 0.3, weight: 2, heuristic: 'count', macro: false }],
  ['Neu', {}],
];

const scenarios: Scenario[] = [
  { name: 'Meine Rangieranlage', input: realLayout(), candidates: 24, maxNodes: 100_000 },
  {
    name: 'Testanlage (Weiche, 2 Gleise)',
    input: testLayout(2, 2, 3),
    candidates: 16,
    maxNodes: 20_000,
  },
  {
    name: 'Testanlage kurzes Ausziehgleis, lange Gleise',
    input: testLayout(1, 3, 4),
    candidates: 16,
    maxNodes: 20_000,
  },
];

describe.skipIf(!enabled)('Solver-Messung', () => {
  it('Kandidaten mit festem Knotenbudget', () => {
    for (const scenario of scenarios) {
      const created = createContext(scenario.input);
      if (created.status !== 'ok') throw new Error(created.message);
      const { context } = created;
      const rng = createRng(7);
      const candidates = interleaveFamilies(rng, enumerateParams(context, rng))
        .map((params) => candidateFromParams(context, params))
        .filter((candidate) => !goalSatisfied(context.model, context.state, candidate.goal))
        .slice(0, scenario.candidates);
      for (const [variant, settings] of configurations) {
        log(
          `\n### ${scenario.name}: ${variant} (je Kandidat ${scenario.maxNodes} Knoten, erste Lok)\n`,
        );
        log('| # | Art | Status | Knoten | Fahrten | optimal | ms |');
        log('|---|---|---|---|---|---|---|');
        const sum = { SOLVED: 0, UNKNOWN: 0, UNSOLVABLE: 0, ms: 0 };
        candidates.forEach((candidate, index) => {
          const started = performance.now();
          const result = solve(
            context.model,
            context.state,
            candidate.goal,
            context.locoIds.slice(0, 1),
            {
              maxNodes: scenario.maxNodes,
              timeMs: 1e9,
              ...settings,
            },
          );
          const ms = performance.now() - started;
          sum[result.status] += 1;
          sum.ms += ms;
          if (result.status === 'SOLVED') {
            const check = replay(
              scenario.input.content,
              scenario.input.system,
              context.model,
              context.state,
              result.moves,
              candidate.goal,
            );
            expect(check.ok).toBe(true);
          }
          log(
            `| ${index + 1} | ${candidate.params.family} | ${result.status} | ${result.stats.expanded} | ${
              result.status === 'SOLVED' ? result.moves.length : '–'
            } | ${result.status === 'SOLVED' ? (result.optimal ? 'ja' : 'nein') : '–'} | ${Math.round(ms)} |`,
          );
        });
        log(
          `\nSumme: gelöst ${sum.SOLVED}, UNKNOWN ${sum.UNKNOWN}, UNSOLVABLE ${sum.UNSOLVABLE}, ${Math.round(sum.ms)} ms`,
        );
      }
    }
  }, 1_800_000);

  it('Generator mit Standardbudget (Meine Rangieranlage, seed 7, 3 Angebote)', () => {
    for (const seed of [7, 8, 9, 10, 11]) {
      const started = performance.now();
      const result = generateOrders({ ...realLayout(), seed, count: 3, difficulties: [] });
      const ms = performance.now() - started;
      if (result.status !== 'ok') throw new Error(result.status);
      log(
        `\nGenerator seed ${seed}: ${Math.round(ms)} ms, untersucht ${result.stats.examined}, gelöst ${result.stats.solved}, UNKNOWN ${result.stats.unknown}, UNSOLVABLE ${result.stats.unsolvable}; Angebote: ${result.offers
          .map(
            (offer) =>
              `${offer.family} (${offer.solution.moves.length} F., Loks ${offer.eligibleLocoIds.length})`,
          )
          .join(', ')}`,
      );
    }
  }, 600_000);

  it('Ausgabe', () => {
    if (out) writeFileSync(out, lines.join('\n') + '\n');
  });
});
