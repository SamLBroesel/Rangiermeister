// Vordefinierte und generierte Szenarien (docs/Szenarien.md): Zielableitung, Kettenprüfung mit dem
// Solver, mitgeliefertes Szenario „Montagmorgen an der Übergabe“, Rangliste.
import { describe, expect, it } from 'vitest';
import {
  bestRun,
  formatDuration,
  rankedRuns,
  runOf,
  type ScenarioRun,
} from '../src/domain/session/scenario';
import {
  estimatedMinutes,
  resolveStepParams,
  scenarioDefinitionSchema,
  scenarioDifficulty,
  type ResolveContext,
  type ScenarioDefinition,
} from '../src/domain/session/scenarioDefinition';
import type { Session } from '../src/domain/session/session';
import { defaultCandidateBudget } from '../src/generator/orders';
import { compileScenario } from '../src/generator/scenarioCompile';
import { builtInScenarios } from '../src/library/scenarioLibrary';
import { requireTrackSystem } from '../src/library/trackSystems';

const system = requireTrackSystem('maerklin-c');

function context(sequences: Record<string, string[]>): ResolveContext {
  return {
    sequences: new Map(Object.entries(sequences)),
    wagonLocationIds: Object.keys(sequences).filter((id) => id !== 'shed'),
    vehicleType: (id) => (id.startsWith('k') ? 'Kessel' : 'offen'),
    name: (id) => id,
  };
}

describe('Schrittziele → Auftragsparameter', () => {
  const ctx = context({ a: ['k1', 'k2', 'o1'], b: ['o2'], c: [], shed: [] });

  it('Einzelwagen: Herkunft und Position aus dem Zustand', () => {
    expect(
      resolveStepParams({ kind: 'single', wagon: 'k2', target: 'c', side: 'back' }, ctx),
    ).toEqual({
      ok: true,
      params: {
        family: 'single',
        source: 'a',
        index: 1,
        count: 3,
        wagon: 'k2',
        target: 'c',
        side: 'back',
      },
    });
    const same = resolveStepParams(
      { kind: 'single', wagon: 'o2', target: 'b', side: 'front' },
      ctx,
    );
    expect(same.ok).toBe(false);
    const shed = resolveStepParams(
      { kind: 'single', wagon: 'o2', target: 'shed', side: 'front' },
      ctx,
    );
    expect(shed).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/kein Standort für Wagen/),
    });
  });

  it('Gruppe nur geschlossen an einem Ende', () => {
    expect(
      resolveStepParams(
        { kind: 'group', wagons: ['k1', 'k2'], target: 'c', targetSide: 'front' },
        ctx,
      ),
    ).toMatchObject({ ok: true, params: { source: 'a', side: 'front' } });
    expect(
      resolveStepParams(
        { kind: 'group', wagons: ['k2', 'o1'], target: 'c', targetSide: 'front' },
        ctx,
      ),
    ).toMatchObject({ ok: true, params: { side: 'back' } });
    expect(
      resolveStepParams(
        { kind: 'group', wagons: ['k1', 'o1'], target: 'c', targetSide: 'front' },
        ctx,
      ).ok,
    ).toBe(false);
  });

  it('Tausch, Freiräumen, Sammeln, Bauart', () => {
    expect(
      resolveStepParams({ kind: 'swap', firstWagon: 'k1', secondWagon: 'o2', side: 'front' }, ctx),
    ).toMatchObject({
      ok: true,
      params: { first: 'a', second: 'b' },
    });
    expect(
      resolveStepParams({ kind: 'swap', firstWagon: 'k2', secondWagon: 'o2', side: 'front' }, ctx)
        .ok,
    ).toBe(false);
    expect(resolveStepParams({ kind: 'clear', location: 'c' }, ctx).ok).toBe(false);
    expect(resolveStepParams({ kind: 'clear', location: 'a' }, ctx)).toMatchObject({
      params: { wagons: ['k1', 'k2', 'o1'] },
    });
    expect(
      resolveStepParams({ kind: 'collect', wagons: ['k1', 'o2'], target: 'c' }, ctx),
    ).toMatchObject({
      params: {
        items: [
          { wagon: 'k1', source: 'a' },
          { wagon: 'o2', source: 'b' },
        ],
      },
    });
    expect(
      resolveStepParams({ kind: 'type', vehicleType: 'Kessel', target: 'c' }, ctx),
    ).toMatchObject({
      params: { wagons: ['k1', 'k2'] },
    });
  });
});

describe('Rangliste', () => {
  const run = (number: number, minutes: number, skippedSteps = 0): ScenarioRun => ({
    sessionId: `s${number}`,
    number,
    startedAt: '2026-12-17T08:00:00.000Z',
    finishedAt: '2026-12-17T09:00:00.000Z',
    durationMs: minutes * 60_000,
    skippedSteps,
  });

  it('gewertete Läufe nach Dauer, übersprungene ohne Platz', () => {
    const runs = [run(1, 40), run(2, 30, 1), run(3, 35), run(4, 35)];
    expect(rankedRuns(runs).map((entry) => [entry.number, entry.rank])).toEqual([
      [3, 1],
      [4, 2],
      [1, 3],
      [2, null],
    ]);
    expect(bestRun(runs)?.number).toBe(3);
    expect(bestRun([run(1, 10, 2)])).toBeNull();
  });

  it('Lauf ab Bestätigung der Aufstellung, laufende Nummer, nur einmal je Betriebstag', () => {
    const session = {
      id: 'x',
      confirmedAt: '2026-12-17T08:00:00.000Z',
      scenario: { scenarioId: 'sc', name: 'S', steps: [], progress: 0, skipped: 0 },
    } as unknown as Session;
    const first = runOf(session, '2026-12-17T08:42:05.000Z', [run(1, 10), run(2, 12)]);
    expect(first).toMatchObject({ number: 3, durationMs: 42 * 60_000 + 5000, skippedSteps: 0 });
    expect(runOf(session, '2026-12-17T09:00:00.000Z', [first!])).toBeNull();
    expect(formatDuration(42 * 60_000 + 5000)).toBe('42:05');
    expect(formatDuration(3_930_000)).toBe('1:05:30');
  });

  it('Schwierigkeit und Dauer aus den Fahrten', () => {
    expect(scenarioDifficulty([3, 13, 6, 5, 11])).toBe('medium');
    expect(scenarioDifficulty([2, 3, 4])).toBe('easy');
    expect(estimatedMinutes([3, 13, 6, 5, 11])).toBe(50);
    expect(estimatedMinutes([1])).toBe(5);
  });
});

describe('Mitgeliefertes Szenario „Montagmorgen an der Übergabe“', () => {
  const builtIn = builtInScenarios().find((entry) => entry.builtInId === 'montagmorgen')!;

  it('Vorlage ist gültig und erzählt eine Geschichte', () => {
    expect(builtIn).toBeDefined();
    expect(scenarioDefinitionSchema.parse(builtIn.definition)).toBeTruthy();
    expect(builtIn.definition.steps.every((step) => step.story.length > 20)).toBe(true);
  });

  it('jeder Schritt ist aus dem Ende des vorigen lösbar, zugestellte Wagen bleiben stehen', () => {
    const result = compileScenario({
      definition: builtIn.definition,
      content: builtIn.layout,
      system,
      fleet: builtIn.vehicles,
    });
    if (!result.ok) throw new Error(result.problems.join(' '));
    const { scenario } = result;
    expect(scenario.steps).toHaveLength(5);
    expect(scenario.difficulty).toBe('medium');
    expect(scenario.durationMin).toBeLessThanOrEqual(60);
    for (const step of scenario.steps) {
      expect(step.offer.eligibleLocoIds.length).toBeGreaterThan(0);
      expect(step.story).toBeTruthy();
    }
    // Schritt 3 (Offener Güterwagen) hält Aral und Shell im Unteren Tanklager fest.
    const third = scenario.steps[2]!;
    const id = (name: string) => builtIn.vehicles.find((vehicle) => vehicle.name === name)!.id;
    const tankFarm = builtIn.layout.locations.find((l) => l.name === 'Unteres Tanklager')!.id;
    expect(third.offer.goal.conditions).toContainEqual({
      kind: 'contains',
      locationId: tankFarm,
      wagonIds: [id('Kesselwagen Aral'), id('Kesselwagen Shell')],
    });
    expect(third.text).toMatch(/Bereits zugestellt/);
  }, 120_000);

  it('jeder Schritt ist auch mit dem Spielbudget lösbar (Neuberechnung beim Spielen)', () => {
    const play = compileScenario({
      definition: builtIn.definition,
      content: builtIn.layout,
      system,
      fleet: builtIn.vehicles,
      // Knoten wie beim Spielen, Zeit ohne Grenze (Tests laufen parallel unter Last).
      budget: { ...defaultCandidateBudget, timeMs: 600_000 },
    });
    expect(play.ok ? play.scenario.movesPerStep : play.problems).toEqual([3, 13, 6, 5, 11]);
  }, 120_000);

  it('unbekannte Fahrzeuge und erfüllte Ziele werden abgelehnt', () => {
    const broken: ScenarioDefinition = {
      ...builtIn.definition,
      start: [
        ...builtIn.definition.start,
        { locationId: builtIn.definition.start[0]!.locationId, vehicleIds: ['gibt-es-nicht'] },
      ],
    };
    const unknown = compileScenario({
      definition: broken,
      content: builtIn.layout,
      system,
      fleet: builtIn.vehicles,
    });
    expect(unknown).toMatchObject({ ok: false, problems: [expect.stringMatching(/Unbekanntes/)] });

    const first = builtIn.definition.steps[0]!;
    const twice: ScenarioDefinition = { ...builtIn.definition, steps: [first, first] };
    const satisfied = compileScenario({
      definition: twice,
      content: builtIn.layout,
      system,
      fleet: builtIn.vehicles,
    });
    expect(satisfied).toMatchObject({ ok: false, stepIndex: 1 });
  }, 60_000);
});

describe('Mitgeliefertes Testszenario „Testfahrt: ein Wagen“', () => {
  it('ein Auftrag, eine Lok, ein Wagen, schnell lösbar', () => {
    const builtIn = builtInScenarios().find((entry) => entry.builtInId === 'testfahrt')!;
    expect(builtIn.vehicles.map((vehicle) => vehicle.kind).sort()).toEqual(['locomotive', 'wagon']);
    const result = compileScenario({
      definition: builtIn.definition,
      content: builtIn.layout,
      system,
      fleet: builtIn.vehicles,
      budget: { ...defaultCandidateBudget, timeMs: 600_000 },
    });
    if (!result.ok) throw new Error(result.problems.join(' '));
    expect(result.scenario.steps).toHaveLength(1);
    expect(result.scenario.difficulty).toBe('easy');
    expect(result.scenario.movesPerStep[0]).toBeLessThanOrEqual(4);
  }, 60_000);
});
