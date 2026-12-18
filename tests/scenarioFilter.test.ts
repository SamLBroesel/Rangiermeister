// Filter und Sortierung der Szenarienliste.
import { describe, expect, it } from 'vitest';
import type { Scenario, ScenarioRun } from '../src/domain/session/scenario';
import {
  defaultScenarioFilter,
  matchesFilter,
  scenarioLocomotives,
  sortScenarios,
  type ScenarioFilter,
} from '../src/features/scenarios/scenarioFilter';

function run(durationMs: number, number: number): ScenarioRun {
  return {
    sessionId: `s${number}`,
    number,
    startedAt: '2026-12-18T10:00:00.000Z',
    finishedAt: '2026-12-18T11:00:00.000Z',
    durationMs,
    skippedSteps: 0,
  } as ScenarioRun;
}

function scenario(name: string, extra: Partial<Scenario>): Scenario {
  return {
    id: name,
    name,
    createdAt: '2026-12-01T00:00:00.000Z',
    steps: [],
    runs: [],
    origin: 'builtIn',
    locomotives: [],
    vehicles: [],
    ...extra,
  } as unknown as Scenario;
}

const loco = (id: string, name: string) => ({
  locomotives: [{ vehicleId: id, traitId: 't' }],
  vehicles: [{ id, name, kind: 'locomotive' }] as never,
});
const a = scenario('A', {
  difficulty: 'easy',
  durationMin: 15,
  steps: [{}, {}] as never,
  ...loco('br80', 'BR 80'),
});
const b = scenario('B', {
  difficulty: 'hard',
  durationMin: 60,
  steps: [{}] as never,
  runs: [run(50_000, 1), run(40_000, 2)],
  locomotives: [
    { vehicleId: 'g6', traitId: 't' },
    { vehicleId: 'br80', traitId: 't' },
  ],
  vehicles: [
    { id: 'g6', name: 'G6', kind: 'locomotive' },
    { id: 'br80', name: 'BR 80', kind: 'locomotive' },
  ] as never,
});
const c = scenario('C', {
  difficulty: 'medium',
  durationMin: 30,
  origin: 'generated',
  steps: [{}, {}, {}] as never,
  runs: [run(70_000, 1)],
  ...loco('g6', 'G6'),
});
const all = [a, b, c];

const only = (change: Partial<ScenarioFilter>) =>
  all.filter((entry) => matchesFilter(entry, { ...defaultScenarioFilter, ...change }));
const names = (list: Scenario[]) => list.map((entry) => entry.name);

describe('Szenarienfilter', () => {
  it('Dauerbereiche schließen beide Grenzen ein', () => {
    expect(names(only({ duration: '0-15' }))).toEqual(['A']);
    expect(names(only({ duration: '15-30' }))).toEqual(['A', 'C']);
    expect(names(only({ duration: '30-45' }))).toEqual(['C']);
    expect(names(only({ duration: '45-60' }))).toEqual(['B']);
    expect(names(only({ duration: '60+' }))).toEqual(['B']);
  });

  it('Schwierigkeit, gespielt, Herkunft', () => {
    expect(names(only({ difficulty: 'medium' }))).toEqual(['C']);
    expect(names(only({ played: 'played' }))).toEqual(['B', 'C']);
    expect(names(only({ played: 'unplayed' }))).toEqual(['A']);
    expect(names(only({ origin: 'generated' }))).toEqual(['C']);
    expect(names(only({ origin: 'builtIn', played: 'played' }))).toEqual(['B']);
  });

  it('Lok: ein Treffer unter den Loks des Szenarios reicht', () => {
    expect(names(only({ locomotive: 'br80' }))).toEqual(['A', 'B']);
    expect(names(only({ locomotive: 'g6' }))).toEqual(['B', 'C']);
    expect(names(only({ locomotive: 'g6', difficulty: 'hard' }))).toEqual(['B']);
    expect(scenarioLocomotives(all)).toEqual([
      { id: 'br80', name: 'BR 80' },
      { id: 'g6', name: 'G6' },
    ]);
  });
});

describe('Szenariensortierung', () => {
  it('auf- und absteigend nach jedem Merkmal', () => {
    expect(names(sortScenarios(all, 'duration', 'asc'))).toEqual(['A', 'C', 'B']);
    expect(names(sortScenarios(all, 'duration', 'desc'))).toEqual(['B', 'C', 'A']);
    expect(names(sortScenarios(all, 'difficulty', 'desc'))).toEqual(['B', 'C', 'A']);
    expect(names(sortScenarios(all, 'played', 'desc'))).toEqual(['B', 'C', 'A']);
    expect(names(sortScenarios(all, 'steps', 'asc'))).toEqual(['B', 'A', 'C']);
  });

  it('ohne Bestzeit immer am Ende', () => {
    expect(names(sortScenarios(all, 'best', 'asc'))).toEqual(['B', 'C', 'A']);
    expect(names(sortScenarios(all, 'best', 'desc'))).toEqual(['C', 'B', 'A']);
  });

  it('Standard: Mitgelieferte nach Schwierigkeit und Dauer zuerst', () => {
    expect(names(sortScenarios(all, 'standard', 'asc'))).toEqual(['A', 'B', 'C']);
  });
});
