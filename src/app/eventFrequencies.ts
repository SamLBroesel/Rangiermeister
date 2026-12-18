// Häufigkeiten je Ereignisart und je Lokeigenschaft: einmal unter Einstellungen gepflegt, gelten
// für alle Betriebstage. Wie die Darstellung nur lokal im Browser gemerkt
// (docs/Betriebsbedingungen.md, docs/Lokeigenschaften.md).
import { useCallback, useState } from 'react';
import { normalizeFrequencies, type Frequency } from '../domain/frequency';
import {
  defaultEventSettings,
  normalizeEventFrequencies,
  type EventFrequencies,
  type EventSettings,
} from '../domain/session/events';
import { traitLibrary } from '../library/traits';

const eventKey = 'rangiermeister.eventFrequencies';
const traitKey = 'rangiermeister.traitFrequencies';
const chanceKey = 'rangiermeister.baseChances';
const setupKey = 'rangiermeister.eventSetup';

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

/**
 * Zuletzt beim Aufstellen gewählte Ereignis-Optionen (an/aus, Auslösezeitpunkte), damit der
 * Schalter beim nächsten Betriebstag so steht wie beim letzten. Die Wahrscheinlichkeit kommt aus den
 * Einstellungen (Basiswert).
 */
export function loadEventSetup(): EventSettings {
  const raw = read(setupKey) as Partial<EventSettings> | undefined;
  return {
    ...defaultEventSettings,
    ...(typeof raw?.enabled === 'boolean' ? { enabled: raw.enabled } : {}),
    ...(typeof raw?.atStart === 'boolean' ? { atStart: raw.atStart } : {}),
    ...(typeof raw?.afterOrders === 'boolean' ? { afterOrders: raw.afterOrders } : {}),
  };
}

export function saveEventSetup(settings: EventSettings): void {
  try {
    window.localStorage.setItem(
      setupKey,
      JSON.stringify({
        enabled: settings.enabled,
        atStart: settings.atStart,
        afterOrders: settings.afterOrders,
      }),
    );
  } catch {
    // Ohne Speicher gilt beim nächsten Mal die Vorgabe.
  }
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
