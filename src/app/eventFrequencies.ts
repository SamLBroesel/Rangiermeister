// Häufigkeiten je Ereignisart und je Lokeigenschaft: einmal unter Einstellungen gepflegt, gelten
// für alle Betriebstage. Wie die Darstellung nur lokal im Browser gemerkt
// (docs/Betriebsbedingungen.md, docs/Lokeigenschaften.md).
import { useCallback, useState } from 'react';
import { normalizeFrequencies, type Frequency } from '../domain/frequency';
import { normalizeEventFrequencies, type EventFrequencies } from '../domain/session/events';
import { traitLibrary } from '../library/traits';

const eventKey = 'rangiermeister.eventFrequencies';
const traitKey = 'rangiermeister.traitFrequencies';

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
