// Filter und Sortierung der Szenarienliste.
import { describe, expect, it } from 'vitest';
import type { Scenario, ScenarioRun } from '../src/domain/session/scenario';
import {
  defaultScenarioFilter,
  matchesFilter,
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
    ...extra,
  } as unknown as Scenario;
}

const a = scenario('A', { difficulty: 'easy', durationMin: 15, steps: [{}, {}] as never });
const b = scenario('B', {
  difficulty: 'hard',
  durationMin: 60,
  steps: [{}] as never,
  runs: [run(50_000, 1), run(40_000, 2)],
});
const c = scenario('C', {
  difficulty: 'medium',
  durationMin: 30,
  origin: 'generated',
  steps: [{}, {}, {}] as never,
  runs: [run(70_000, 1)],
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
