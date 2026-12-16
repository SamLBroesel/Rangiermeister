// Vergleich von Suchvarianten (nur mit SOLVER_BENCH=1).
import { writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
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
  interleaveFamilies,
} from '../../src/generator/orders';
import { solve, type SolveBudget } from '../../src/solver/solver';
import { requireTrackSystem } from '../../src/library/trackSystems';

const variants: [string, Partial<SolveBudget>][] = JSON.parse(
  process.env.SOLVER_VARIANTS ??
    '[["w2 count",{}],["w4 count",{"weight":4}],["w2 blockers",{"heuristic":"blockers"}],["w4 blockers",{"weight":4,"heuristic":"blockers"}],["w8 blockers",{"weight":8,"heuristic":"blockers"}]]',
) as [string, Partial<SolveBudget>][];

describe.skipIf(!process.env.SOLVER_BENCH)('Varianten', () => {
  it('Meine Rangieranlage', () => {
    const created = createContext({
      content: fixture.layout as unknown as LayoutContent,
      system: requireTrackSystem('maerklin-c'),
      vehicles: fixture.vehicles as unknown as SessionVehicle[],
      locomotives: fixture.locomotives as SessionLocomotive[],
      placements: fixture.placements as Placement[],
      stateRevision: 1,
    });
    if (created.status !== 'ok') throw new Error();
    const { context } = created;
    const rng = createRng(7);
    const count = Number(process.env.SOLVER_CANDIDATES ?? 12);
    const nodes = Number(process.env.SOLVER_NODES ?? 20000);
    const candidates = interleaveFamilies(rng, enumerateParams(context, rng))
      .map((params) => candidateFromParams(context, params))
      .filter((c) => !goalSatisfied(context.model, context.state, c.goal))
      .slice(0, count);
    const lines: string[] = [`${count} Kandidaten, ${nodes} Knoten`];
    for (const [name, patch] of variants) {
      let solved = 0;
      let moves = 0;
      let ms = 0;
      const row: string[] = [];
      for (const c of candidates) {
        const t = performance.now();
        const r = solve(context.model, context.state, c.goal, [context.locoIds[0]!], {
          maxNodes: nodes,
          timeMs: 1e9,
          breadthShare: 0.3,
          ...patch,
        });
        ms += performance.now() - t;
        if (r.status === 'SOLVED') {
          solved += 1;
          moves += r.moves.length;
          row.push(`${c.params.family}:${r.moves.length}`);
        } else row.push(`${c.params.family}:${r.status[0]}`);
      }
      lines.push(
        `${name}: gelöst ${solved}/${count}, Fahrten Σ ${moves}, ${Math.round(ms)} ms | ${row.join(' ')}`,
      );
    }
    writeFileSync(process.env.SOLVER_BENCH_OUT ?? 'variants.txt', lines.join('\n') + '\n');
  }, 1_800_000);
});
