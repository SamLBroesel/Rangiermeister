// Filter und Sortierung der Szenarienliste (docs/Szenarien.md). Rein, ohne UI; die Auswahl wird auf
// dem Gerät gemerkt (localStorage), nicht abgeglichen.
import { bestRun, type Scenario, type ScenarioOrigin } from '../../domain/session/scenario';
import type { Difficulty } from '../../domain/shunting/order';

/** Dauerbereiche in Minuten, Grenzen eingeschlossen: 15 Min. zählt zu 0–15 und zu 15–30. */
export const durationRanges = {
  '0-15': { label: '0–15 Min.', min: 0, max: 15 },
  '15-30': { label: '15–30 Min.', min: 15, max: 30 },
  '30-45': { label: '30–45 Min.', min: 30, max: 45 },
  '45-60': { label: '45–60 Min.', min: 45, max: 60 },
  '60+': { label: 'ab 60 Min.', min: 60, max: Infinity },
} as const;
export type DurationRange = keyof typeof durationRanges;

export type SortKey = 'standard' | 'duration' | 'difficulty' | 'best' | 'played' | 'steps';
export type SortDirection = 'asc' | 'desc';

export const sortLabels: Record<SortKey, string> = {
  standard: 'Standard',
  duration: 'Dauer',
  difficulty: 'Schwierigkeit',
  best: 'Bestzeit',
  played: 'Spielhäufigkeit',
  steps: 'Auftragsanzahl',
};

export interface ScenarioFilter {
  difficulty: Difficulty | 'all';
  played: 'all' | 'played' | 'unplayed';
  origin: ScenarioOrigin | 'all';
  duration: DurationRange | 'all';
  /** Fahrzeug-ID einer Lok, die im Szenario mitfährt. */
  locomotive: string;
  sort: SortKey;
  direction: SortDirection;
}

export const defaultScenarioFilter: ScenarioFilter = {
  difficulty: 'all',
  played: 'all',
  origin: 'all',
  duration: 'all',
  locomotive: 'all',
  sort: 'standard',
  direction: 'asc',
};

/** Loks aller Szenarien (je Fahrzeug-ID einmal), nach Namen sortiert. */
export function scenarioLocomotives(
  scenarios: readonly Scenario[],
): { id: string; name: string }[] {
  const found = new Map<string, string>();
  for (const scenario of scenarios)
    for (const loco of scenario.locomotives) {
      const vehicle = scenario.vehicles.find((entry) => entry.id === loco.vehicleId);
      if (!found.has(loco.vehicleId)) found.set(loco.vehicleId, vehicle?.name ?? loco.vehicleId);
    }
  return [...found]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
}

/** Ist ein Filter gesetzt (Sortierung zählt nicht)? */
export function isFiltered(filter: ScenarioFilter): boolean {
  return (
    filter.difficulty !== 'all' ||
    filter.played !== 'all' ||
    filter.origin !== 'all' ||
    filter.duration !== 'all' ||
    filter.locomotive !== 'all'
  );
}

export function matchesFilter(scenario: Scenario, filter: ScenarioFilter): boolean {
  const runs = scenario.runs?.length ?? 0;
  if (filter.difficulty !== 'all' && scenario.difficulty !== filter.difficulty) return false;
  if (filter.played === 'played' && runs === 0) return false;
  if (filter.played === 'unplayed' && runs > 0) return false;
  if (filter.origin !== 'all' && (scenario.origin ?? 'session') !== filter.origin) return false;
  if (
    filter.locomotive !== 'all' &&
    !scenario.locomotives.some((loco) => loco.vehicleId === filter.locomotive)
  )
    return false;
  if (filter.duration !== 'all') {
    const range = durationRanges[filter.duration];
    const minutes = scenario.durationMin;
    if (minutes === undefined || minutes < range.min || minutes > range.max) return false;
  }
  return true;
}

const difficultyRank: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

/** Mitgelieferte zuerst (nach Schwierigkeit, Dauer, Name), danach die übrigen, neueste zuerst. */
function standardOrder(a: Scenario, b: Scenario): number {
  const aBuiltIn = a.origin === 'builtIn';
  const bBuiltIn = b.origin === 'builtIn';
  if (aBuiltIn !== bBuiltIn) return aBuiltIn ? -1 : 1;
  if (aBuiltIn)
    return (
      (a.difficulty ? difficultyRank[a.difficulty] : 3) -
        (b.difficulty ? difficultyRank[b.difficulty] : 3) ||
      (a.durationMin ?? 0) - (b.durationMin ?? 0) ||
      a.name.localeCompare(b.name, 'de')
    );
  return b.createdAt.localeCompare(a.createdAt);
}

function sortValue(scenario: Scenario, key: Exclude<SortKey, 'standard'>): number | undefined {
  switch (key) {
    case 'duration':
      return scenario.durationMin;
    case 'difficulty':
      return scenario.difficulty ? difficultyRank[scenario.difficulty] : undefined;
    case 'best':
      return bestRun(scenario.runs ?? [])?.durationMs;
    case 'played':
      return scenario.runs?.length ?? 0;
    case 'steps':
      return scenario.steps.length;
  }
}

/**
 * Sortiert nach dem gewählten Merkmal; Szenarien ohne Wert (z. B. ohne Bestzeit) stehen in beiden
 * Richtungen am Ende. Gleichstand: Standardreihenfolge.
 */
export function sortScenarios(
  scenarios: readonly Scenario[],
  sort: SortKey,
  direction: SortDirection,
): Scenario[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...scenarios].sort((a, b) => {
    if (sort === 'standard') return sign * standardOrder(a, b);
    const x = sortValue(a, sort);
    const y = sortValue(b, sort);
    if (x === undefined || y === undefined) {
      if (x !== y) return x === undefined ? 1 : -1;
      return standardOrder(a, b);
    }
    return sign * (x - y) || standardOrder(a, b);
  });
}

const storageKey = 'rangiermeister.scenarioFilter';

export function loadScenarioFilter(): ScenarioFilter {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return defaultScenarioFilter;
    const stored = JSON.parse(raw) as Partial<ScenarioFilter>;
    const pick = <K extends keyof ScenarioFilter>(key: K, allowed: readonly string[]) =>
      typeof stored[key] === 'string' && allowed.includes(stored[key])
        ? (stored[key] as ScenarioFilter[K])
        : defaultScenarioFilter[key];
    return {
      difficulty: pick('difficulty', ['all', 'easy', 'medium', 'hard']),
      played: pick('played', ['all', 'played', 'unplayed']),
      origin: pick('origin', ['all', 'session', 'builtIn', 'generated']),
      duration: pick('duration', ['all', ...Object.keys(durationRanges)]),
      locomotive:
        typeof stored.locomotive === 'string' && stored.locomotive
          ? stored.locomotive
          : defaultScenarioFilter.locomotive,
      sort: pick('sort', Object.keys(sortLabels)),
      direction: pick('direction', ['asc', 'desc']),
    };
  } catch {
    return defaultScenarioFilter;
  }
}

export function saveScenarioFilter(filter: ScenarioFilter): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(filter));
  } catch {
    // Ohne Speicher gilt die Auswahl nur bis zum Verlassen der Seite.
  }
}
