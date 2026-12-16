// Häufigkeiten je Ereignisart und je Lokeigenschaft: einmal unter Einstellungen gepflegt, gelten
// für alle Betriebstage. Wie die Darstellung nur lokal im Browser gemerkt
// (docs/Betriebsbedingungen.md, docs/Lokeigenschaften.md).
import { useCallback, useState } from 'react';
import { normalizeFrequencies, type Frequency } from '../domain/frequency';
import { normalizeEventFrequencies, type EventFrequencies } from '../domain/session/events';
import { traitLibrary } from '../library/traits';

const eventKey = 'rangiermeister.eventFrequencies';
const traitKey = 'rangiermeister.traitFrequencies';
const chanceKey = 'rangiermeister.baseChances';

/** Basiswerte: wie oft überhaupt eine Eigenschaft bzw. ein Ereignis eintritt (Prozent). */
export interface BaseChances {
  trait: number;
  event: number;
}

export const defaultBaseChances: BaseChances = { trait: 25, event: 25 };

export type TraitFrequencyMap = Record<string, Frequency>;

function read(key: string): unknown {
  try {
    const stored = window.localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

export function loadEventFrequencies(): EventFrequencies {
  return normalizeEventFrequencies(read(eventKey));
}

/** Alle Eigenschaften der Bibliothek; Vorgabe „normal“. */
export function loadTraitFrequencies(): TraitFrequencyMap {
  return normalizeFrequencies(
    read(traitKey),
    traitLibrary.map((trait) => trait.id),
    () => 'normal',
  );
}

function clampPercent(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : fallback;
}

export function loadBaseChances(): BaseChances {
  const raw = read(chanceKey) as Partial<BaseChances> | undefined;
  return {
    trait: clampPercent(raw?.trait, defaultBaseChances.trait),
    event: clampPercent(raw?.event, defaultBaseChances.event),
  };
}

function useStored<T>(load: () => T, key: string): [T, (next: T) => void] {
  const [value, setValue] = useState(load);
  const save = useCallback(
    (next: T) => {
      window.localStorage.setItem(key, JSON.stringify(next));
      setValue(next);
    },
    [key],
  );
  return [value, save];
}

export function useEventFrequencies(): [EventFrequencies, (next: EventFrequencies) => void] {
  return useStored(loadEventFrequencies, eventKey);
}

export function useTraitFrequencies(): [TraitFrequencyMap, (next: TraitFrequencyMap) => void] {
  return useStored(loadTraitFrequencies, traitKey);
}

export function useBaseChances(): [BaseChances, (next: BaseChances) => void] {
  return useStored(loadBaseChances, chanceKey);
}
