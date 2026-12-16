// Betriebsbedingungen und Ereignisse (docs/Betriebsbedingungen.md). Optional, standardmäßig aus.
// Auslösung (15.12.2026): zufällig mit einstellbarer Wahrscheinlichkeit, wahlweise zu Beginn und
// nach jedem erledigten Auftrag. Der Wurf ist je Betriebstag und Stand fest (Neuladen würfelt
// nicht neu). Welches Ereignis kommt, bestimmen die Häufigkeiten je Art (aus, selten, normal,
// häufig = Gewicht 0, 1, 2, 4), gepflegt unter Einstellungen für alle Betriebstage.
// Ein Ereignis wird vorgeschlagen und wirkt erst nach Bestätigung durch den Spieler (reale
// Umsetzung). Kein Ereignis während eines offenen Auftrags. Nicht anwendbare Ereignisse werden
// übersprungen. Ereignisse, die Fahrzeuge ändern, erhöhen die Zustandsrevision und machen damit
// alte Lösungen ungültig. Bedingungen (Nachtschicht, Sound, Dampf) gelten je Ereignis zufällig
// für 1–3 erledigte Aufträge.
import {
  frequencies,
  frequencyLabels,
  frequencyWeights,
  normalizeFrequencies,
  weightedOrder,
  type Frequency,
} from '../frequency';
import { createRng, randomInt, seedFrom, shuffle, type Rng } from '../random';
import { locationCardCounts, maxWagonShare, traitPool, weightedTraits } from '../setup/positions';
import type { ShuntingModel } from '../shunting/state';
import { locationSequence, stateFromPlacements } from '../shunting/state';
import type { TrackSystem } from '../track/catalog';
import { locationAllows, openLocations } from '../track/locations';
import type { Placement, Session, SessionTrait, SessionVehicle } from './session';

/** 'prototypical' (Vorbildbetrieb) entfiel am 16.12.2026; bleibt nur für alte Historien lesbar. */
export type EventKind =
  | 'locoChange'
  | 'wagonChange'
  | 'arrival'
  | 'pickup'
  | 'nightShift'
  | 'sound'
  | 'steam'
  | 'prototypical';

export type DrawableEventKind = Exclude<EventKind, 'prototypical'>;

export const eventKinds: readonly DrawableEventKind[] = [
  'locoChange',
  'wagonChange',
  'arrival',
  'pickup',
  'nightShift',
  'sound',
  'steam',
];

export const eventLabels: Record<EventKind, string> = {
  locoChange: 'Lokwechsel',
  wagonChange: 'Wagenwechsel',
  arrival: 'Ankunft',
  pickup: 'Abholung',
  nightShift: 'Nachtschicht',
  sound: 'Lärmbelästigung',
  steam: 'Dampfbetrieb',
  prototypical: 'Vorbildbetrieb',
};

const atmospheric: ReadonlySet<EventKind> = new Set([
  'nightShift',
  'sound',
  'steam',
  'prototypical',
]);

export function isAtmospheric(kind: EventKind): boolean {
  return atmospheric.has(kind);
}

/** Häufigkeitsstufen gemeinsam mit den Lokeigenschaften (domain/frequency.ts). */
export type EventFrequency = Frequency;
export { frequencies as eventFrequencies, frequencyLabels, frequencyWeights };

export type EventFrequencies = Record<DrawableEventKind, EventFrequency>;

/** Vorgaben aus der Durchsprache vom 16.12.2026. */
export const defaultEventFrequencies: EventFrequencies = {
  locoChange: 'rare',
  wagonChange: 'normal',
  arrival: 'normal',
  pickup: 'normal',
  nightShift: 'often',
  sound: 'often',
  steam: 'rare',
};

/** Gespeicherte Häufigkeiten lesen; Unbekanntes fällt auf die Vorgabe zurück. */
export function normalizeEventFrequencies(raw: unknown): EventFrequencies {
  return normalizeFrequencies(raw, eventKinds, (kind) => defaultEventFrequencies[kind]);
}

/** Frühere Auslösung (bis 15.12.2026), nur noch zum Lesen alter Betriebstage. */
export type LegacyEventTrigger =
  { kind: 'start' } | { kind: 'afterOrders'; count: number } | { kind: 'manual' };

export interface EventSettings {
  enabled: boolean;
  /** Wahrscheinlichkeit in Prozent, dass zu einem Auslösezeitpunkt ein Ereignis eintritt. */
  chance: number;
  /** Auslösung zu Beginn des Betriebstags. */
  atStart: boolean;
  /** Auslösung nach jedem erledigten Auftrag. */
  afterOrders: boolean;
}

export const defaultEventSettings: EventSettings = {
  enabled: false,
  chance: 25,
  atStart: true,
  afterOrders: true,
};

/** Einstellungen alter Betriebstage (mit trigger, kinds, durationOrders) in die heutige Form. */
export function normalizeEventSettings(
  raw: (Partial<EventSettings> & { trigger?: LegacyEventTrigger }) | undefined,
): EventSettings | undefined {
  if (!raw) return undefined;
  const enabled = raw.enabled ?? false;
  if (typeof raw.chance === 'number') {
    return {
      enabled,
      chance: raw.chance,
      atStart: raw.atStart ?? false,
      afterOrders: raw.afterOrders ?? false,
    };
  }
  const trigger = raw.trigger;
  if (trigger?.kind === 'start') return { enabled, chance: 100, atStart: true, afterOrders: false };
  if (trigger?.kind === 'afterOrders') {
    return {
      enabled,
      chance: Math.round(100 / Math.max(1, trigger.count)),
      atStart: false,
      afterOrders: true,
    };
  }
  if (trigger?.kind === 'manual') return { enabled, chance: 0, atStart: false, afterOrders: false };
  return { ...defaultEventSettings, enabled };
}

/** Mindestzahl Wagen, die eine Abholung auf der Anlage lässt. */
export const minWagonsAfterPickup = 4;

export interface EventChange {
  /** Ersetztes oder abgeholtes Fahrzeug. */
  removeId?: string;
  /** Neues Fahrzeug (eingefroren) samt Standort und Position in der Folge ab Zufahrt. */
  add?: { vehicle: SessionVehicle; locationId: string; index: number };
  /** Neue Eigenschaft bei Lokwechsel. */
  trait?: SessionTrait;
}

export interface SessionEvent {
  id: string;
  kind: EventKind;
  status: 'proposed' | 'active' | 'done' | 'skipped';
  /** Zahl erledigter Aufträge beim Vorschlag (Auslösung „nach N“ genau einmal je Stand). */
  atCompleted: number;
  /** Atmosphärisch: aktiv bis zu dieser Zahl erledigter Aufträge. */
  untilCompleted?: number;
  change?: EventChange;
  text: string;
  proposedAt: string;
}

/**
 * Tritt bei diesem Stand ein Ereignis ein? Zu Beginn (0 erledigte Aufträge) bzw. nach jedem
 * erledigten Auftrag wird einmal mit der eingestellten Wahrscheinlichkeit gewürfelt; der Wurf
 * hängt nur von Betriebstag und Stand ab.
 */
export function eventDue(
  rawSettings: EventSettings | undefined,
  events: readonly SessionEvent[],
  completed: number,
  sessionId: string,
): boolean {
  const settings = normalizeEventSettings(rawSettings);
  if (!settings?.enabled) return false;
  if (events.some((event) => event.status === 'proposed')) return false;
  if (events.some((event) => event.atCompleted === completed)) return false;
  if (completed === 0 ? !settings.atStart : !settings.afterOrders) return false;
  return eventRoll(sessionId, completed) < settings.chance;
}

/** Fester Wurf 0…<100 je Betriebstag und Stand. */
export function eventRoll(sessionId: string, completed: number): number {
  return createRng(seedFrom(`${sessionId}-event-${completed}`))() * 100;
}

/** Aktive atmosphärische Bedingungen beim aktuellen Stand. */
export function activeConditions(
  events: readonly SessionEvent[],
  completed: number,
): SessionEvent[] {
  return events.filter(
    (event) =>
      event.status === 'active' &&
      (event.untilCompleted === undefined || completed < event.untilCompleted),
  );
}

export interface DrawInput {
  session: Session;
  model: ShuntingModel;
  /** Einsatzbereite Fahrzeuge des Fuhrparks (für Wechsel und Ankunft). */
  fleet: readonly SessionVehicle[];
  traits: readonly SessionTrait[];
  completed: number;
  /** Häufigkeiten je Art (Einstellungen). */
  frequencies: EventFrequencies;
  /** Häufigkeiten je Lokeigenschaft (Einstellungen) für den Lokwechsel; fehlt = alle normal. */
  traitFrequencies?: Readonly<Record<string, Frequency>>;
  /** Für die Obergrenze der Wagen (80 % der Positionen) bei Ankunft. */
  system: TrackSystem;
  rng: Rng;
  id: string;
  now: string;
}

function capacityOf(model: ShuntingModel, locationId: string): number {
  const info = model.network.locations.get(locationId);
  const segment = info
    ? model.network.segments[model.network.segmentIndex.get(info.segmentId) ?? -1]
    : undefined;
  return segment?.capacityMm ?? 0;
}

function usedIn(session: Session, locationId: string): number {
  return session.placements
    .filter((placement) => placement.locationId === locationId)
    .reduce(
      (sum, placement) =>
        sum + (session.vehicles.find((v) => v.id === placement.vehicleId)?.lengthMm ?? 0),
      0,
    );
}

function name(vehicle: SessionVehicle): string {
  return vehicle.name;
}

function locationName(session: Session, id: string): string {
  return session.layout.locations.find((location) => location.id === id)?.name ?? id;
}

/** Höchstzahl Wagen auf der Anlage: 80 % der Wagenpositionen offener Standorte (wie Aufstellung). */
export function wagonLimit(session: Session, system: TrackSystem): number {
  const counts = locationCardCounts(session.layout, system, session.vehicles);
  const slots = openLocations(session.layout)
    .filter((location) => locationAllows(session.layout, location).wagons)
    .reduce((sum, location) => sum + (counts.get(location.id) ?? 0), 0);
  return Math.floor(slots * maxWagonShare);
}

/** Übergabegleise des Betriebstags (ohne abgewählte). */
function transferTracks(session: Session) {
  return openLocations(session.layout).filter((location) => location.transferTrack === true);
}

/** Dauer einer Bedingung: zufällig 1–3 erledigte Aufträge. */
function conditionUntil(input: DrawInput): number {
  return input.completed + 1 + randomInt(input.rng, 3);
}

/** Konkreten Vorschlag für ein Ereignis bilden; null = hier nicht anwendbar. */
function propose(
  kind: DrawableEventKind,
  input: DrawInput,
): Omit<SessionEvent, 'id' | 'proposedAt' | 'atCompleted' | 'status'> | null {
  const { session, model, fleet, rng } = input;
  const inSession = new Set(session.vehicles.map((vehicle) => vehicle.id));
  const placementOf = (id: string) => session.placements.find((p) => p.vehicleId === id);
  const state = () => stateFromPlacements(model, session.placements);
  const indexOf = (placement: Placement) =>
    locationSequence(model, state(), placement.locationId).indexOf(placement.vehicleId);
  const spare = (kindWanted: 'locomotive' | 'wagon') =>
    shuffle(
      rng,
      fleet.filter((v) => v.kind === kindWanted && !inSession.has(v.id)),
    );
  const locos = session.vehicles.filter((v) => v.kind === 'locomotive');
  const wagons = session.vehicles.filter((v) => v.kind === 'wagon');
  switch (kind) {
    case 'locoChange':
    case 'wagonChange': {
      const isLoco = kind === 'locoChange';
      for (const old of shuffle(rng, isLoco ? locos : wagons)) {
        const placement = placementOf(old.id);
        if (!placement) continue;
        const free =
          capacityOf(model, placement.locationId) - usedIn(session, placement.locationId);
        const replacement = spare(isLoco ? 'locomotive' : 'wagon').find(
          (v) => v.lengthMm <= old.lengthMm + free,
        );
        if (!replacement) continue;
        let trait: SessionTrait | undefined;
        if (isLoco) {
          // Die neue Lok erhält wie beim Start nur mit der eingestellten Wahrscheinlichkeit eine
          // Eigenschaft aus den eingeschalteten Gruppen (Bonus/Malus), keine doppelten.
          const chance = (session.settings.traitChance ?? 100) / 100;
          if (rng() < chance) {
            const taken = new Set(session.setup.locomotives.map((l) => l.traitId));
            const options = traitPool(
              input.traits,
              {
                bonusTraits: session.settings.bonusTraits ?? true,
                malusTraits: session.settings.malusTraits ?? true,
              },
              input.traitFrequencies,
            ).filter((t) => !taken.has(t.id));
            trait = weightedTraits(rng, options, input.traitFrequencies)[0];
          }
        }
        const where = locationName(session, placement.locationId);
        return {
          kind,
          change: {
            removeId: old.id,
            add: {
              vehicle: replacement,
              locationId: placement.locationId,
              index: indexOf(placement),
            },
            ...(trait ? { trait } : {}),
          },
          text: isLoco
            ? `Lokwechsel: ${name(old)} im „${where}“ wird durch ${name(replacement)} ersetzt` +
              (trait ? `; neue Eigenschaft „${trait.name}“.` : '.') +
              ' Erst bestätigen, wenn die Lok real getauscht ist.'
            : `Wagenwechsel: ${name(old)} im „${where}“ wird durch ${name(replacement)} ersetzt. Erst bestätigen, wenn der Wagen real getauscht ist.`,
        };
      }
      return null;
    }
    case 'arrival': {
      // Nur auf Übergabegleise, an das zufahrtferne Ende; höchstens 80 % der Wagenpositionen.
      if (wagons.length + 1 > wagonLimit(session, input.system)) return null;
      const targets = shuffle(rng, transferTracks(session));
      for (const wagon of spare('wagon')) {
        const target = targets.find(
          (location) =>
            capacityOf(model, location.id) - usedIn(session, location.id) >= wagon.lengthMm,
        );
        if (!target) continue;
        const index = session.placements.filter((p) => p.locationId === target.id).length;
        return {
          kind,
          change: { add: { vehicle: wagon, locationId: target.id, index } },
          text: `Ankunft: Der Wagen ${name(wagon)} kommt auf „${target.name}“ an das zufahrtferne Ende. Erst bestätigen, wenn der Wagen real aufgestellt ist.`,
        };
      }
      return null;
    }
    case 'pickup': {
      // Nur von Übergabegleisen, jeweils der zufahrtferne Wagen; mindestens 4 Wagen bleiben.
      if (wagons.length <= minWagonsAfterPickup) return null;
      const wagonIds = new Set(wagons.map((wagon) => wagon.id));
      for (const location of shuffle(rng, transferTracks(session))) {
        const sequence = locationSequence(model, state(), location.id);
        const farthest = [...sequence].reverse().find((id) => wagonIds.has(id));
        const wagon = wagons.find((w) => w.id === farthest);
        if (!wagon) continue;
        return {
          kind,
          change: { removeId: wagon.id },
          text: `Abholung: Der Wagen ${name(wagon)} wird von „${location.name}“ abgeholt. Erst bestätigen, wenn der Wagen real von der Anlage genommen ist.`,
        };
      }
      return null;
    }
    case 'nightShift':
      return {
        kind,
        untilCompleted: conditionUntil(input),
        text: 'Nachtschicht: Alle Loks fahren nun mit Beleuchtung, auch die Anlagenbeleuchtung wird eingeschaltet.',
      };
    case 'sound':
      // Gilt für die Lok des jeweiligen Auftrags; Voraussetzung: eine Soundlok im Betriebstag.
      return locos.some((v) => v.sound)
        ? {
            kind,
            untilCompleted: conditionUntil(input),
            text: 'Lärmbelästigung: Der Lok-Sound wird eingeschaltet.',
          }
        : null;
    case 'steam':
      return locos.some((v) => v.smoke)
        ? {
            kind,
            untilCompleted: conditionUntil(input),
            text: 'Dampfbetrieb: Der Rauchgenerator der Lok wird eingeschaltet.',
          }
        : null;
  }
}

/** Arten in gewichteter Zufallsreihenfolge (ohne „aus“). */
export function weightedKinds(rng: Rng, frequencies: EventFrequencies): DrawableEventKind[] {
  return weightedOrder(rng, eventKinds, (kind) => frequencyWeights[frequencies[kind]]);
}

/** Zufälliges anwendbares Ereignis nach Häufigkeit (null = keines anwendbar). */
export function drawEvent(input: DrawInput): SessionEvent | null {
  for (const kind of weightedKinds(input.rng, input.frequencies)) {
    const proposal = propose(kind, input);
    if (proposal) {
      return {
        ...proposal,
        id: input.id,
        status: 'proposed',
        atCompleted: input.completed,
        proposedAt: input.now,
      };
    }
  }
  return null;
}

/**
 * Bestätigtes Fahrzeugereignis auf den Betriebstag anwenden: Fahrzeuge, Loks, Eigenschaften und
 * Stellplätze (Folge je Standort, dicht ab Zufahrt). Zustandsrevision erhöht der Aufrufer.
 */
export function applyEventChange(session: Session, change: EventChange): Session {
  let vehicles = session.vehicles.filter((v) => v.id !== change.removeId);
  let locomotives = session.setup.locomotives;
  let traits = session.traits;
  const sequences = new Map<string, string[]>();
  for (const location of session.layout.locations) {
    sequences.set(
      location.id,
      session.placements
        .filter((p) => p.locationId === location.id && p.vehicleId !== change.removeId)
        .sort((a, b) => a.offsetMm - b.offsetMm)
        .map((p) => p.vehicleId),
    );
  }
  if (change.add) {
    const { vehicle, locationId, index } = change.add;
    vehicles = [...vehicles, vehicle];
    const list = sequences.get(locationId) ?? [];
    list.splice(Math.max(0, Math.min(index, list.length)), 0, vehicle.id);
    sequences.set(locationId, list);
  }
  if (change.add?.vehicle.kind === 'locomotive') {
    // Lokwechsel: die neue Lok übernimmt den Platz, mit neuer oder ohne Eigenschaft.
    const removed = change.removeId;
    const newTrait = change.trait;
    locomotives = locomotives.map((entry) =>
      entry.vehicleId === removed
        ? { vehicleId: change.add?.vehicle.id ?? entry.vehicleId, traitId: newTrait?.id ?? '' }
        : entry,
    );
    if (newTrait) {
      const used = new Set(locomotives.map((entry) => entry.traitId));
      traits = [...traits.filter((t) => used.has(t.id) && t.id !== newTrait.id), newTrait];
    }
  } else if (change.removeId) {
    locomotives = locomotives.filter((entry) => entry.vehicleId !== change.removeId);
  }
  const placements: Placement[] = [];
  for (const [locationId, list] of sequences) {
    let offset = 0;
    for (const vehicleId of list) {
      placements.push({ vehicleId, locationId, slotId: '', offsetMm: offset });
      offset += vehicles.find((v) => v.id === vehicleId)?.lengthMm ?? 0;
    }
  }
  return { ...session, vehicles, traits, placements, setup: { ...session.setup, locomotives } };
}
