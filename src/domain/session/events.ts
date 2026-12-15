// Betriebsbedingungen und Ereignisse (docs/Betriebsbedingungen.md). Optional, standardmäßig aus.
// Auslösung (15.12.2026): zufällig mit einstellbarer Wahrscheinlichkeit, wahlweise zu Beginn und
// nach jedem erledigten Auftrag. Der Wurf ist je Betriebstag und Stand fest (Neuladen würfelt
// nicht neu).
// Ein Ereignis wird vorgeschlagen und wirkt erst nach Bestätigung durch den Spieler (reale
// Umsetzung). Kein Ereignis während eines offenen Auftrags. Nicht anwendbare Ereignisse werden
// übersprungen. Ereignisse, die Fahrzeuge ändern, erhöhen die Zustandsrevision und machen damit
// alte Lösungen ungültig. Atmosphärische Bedingungen gelten für eine Zahl erledigter Aufträge.
// Häufigkeit und Dauer sind Entwurfswerte.
import { createRng, randomInt, seedFrom, shuffle, type Rng } from '../random';
import type { ShuntingModel } from '../shunting/state';
import { locationSequence, stateFromPlacements } from '../shunting/state';
import { openLocations } from '../track/locations';
import type { Placement, Session, SessionTrait, SessionVehicle } from './session';

export type EventKind =
  | 'locoChange'
  | 'wagonChange'
  | 'arrival'
  | 'pickup'
  | 'nightShift'
  | 'sound'
  | 'steam'
  | 'prototypical';

export const eventKinds: readonly EventKind[] = [
  'locoChange',
  'wagonChange',
  'arrival',
  'pickup',
  'nightShift',
  'sound',
  'steam',
  'prototypical',
];

export const eventLabels: Record<EventKind, string> = {
  locoChange: 'Lokwechsel',
  wagonChange: 'Wagenwechsel',
  arrival: 'Ankunft',
  pickup: 'Abholung',
  nightShift: 'Nachtschicht',
  sound: 'Soundbetrieb',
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
  kinds: EventKind[];
  /** Dauer atmosphärischer Bedingungen in erledigten Aufträgen (Entwurf: 2). */
  durationOrders: number;
}

export const defaultEventSettings: EventSettings = {
  enabled: false,
  chance: 25,
  atStart: true,
  afterOrders: true,
  kinds: [...eventKinds],
  durationOrders: 2,
};

/** Einstellungen alter Betriebstage (mit trigger) in die heutige Form überführen. */
export function normalizeEventSettings(
  raw: (Partial<EventSettings> & { trigger?: LegacyEventTrigger }) | undefined,
): EventSettings | undefined {
  if (!raw) return undefined;
  const base = {
    enabled: raw.enabled ?? false,
    kinds: raw.kinds ?? [...eventKinds],
    durationOrders: raw.durationOrders ?? defaultEventSettings.durationOrders,
  };
  if (typeof raw.chance === 'number') {
    return {
      ...base,
      chance: raw.chance,
      atStart: raw.atStart ?? false,
      afterOrders: raw.afterOrders ?? false,
    };
  }
  const trigger = raw.trigger;
  if (trigger?.kind === 'start') return { ...base, chance: 100, atStart: true, afterOrders: false };
  if (trigger?.kind === 'afterOrders') {
    return {
      ...base,
      chance: Math.round(100 / Math.max(1, trigger.count)),
      atStart: false,
      afterOrders: true,
    };
  }
  if (trigger?.kind === 'manual') return { ...base, chance: 0, atStart: false, afterOrders: false };
  return { ...defaultEventSettings, ...base };
}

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
  settings: EventSettings;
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

/** Konkreten Vorschlag für ein Ereignis bilden; null = hier nicht anwendbar. */
function propose(
  kind: EventKind,
  input: DrawInput,
): Omit<SessionEvent, 'id' | 'proposedAt' | 'atCompleted' | 'status'> | null {
  const { session, model, fleet, rng } = input;
  const inSession = new Set(session.vehicles.map((vehicle) => vehicle.id));
  const placementOf = (id: string) => session.placements.find((p) => p.vehicleId === id);
  const indexOf = (placement: Placement) =>
    locationSequence(
      model,
      stateFromPlacements(model, session.placements),
      placement.locationId,
    ).indexOf(placement.vehicleId);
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
      const wanted = kind === 'locoChange' ? 'locomotive' : 'wagon';
      for (const old of shuffle(rng, kind === 'locoChange' ? locos : wagons)) {
        const placement = placementOf(old.id);
        if (!placement) continue;
        const free =
          capacityOf(model, placement.locationId) - usedIn(session, placement.locationId);
        const replacement = spare(wanted).find((v) => v.lengthMm <= old.lengthMm + free);
        if (!replacement) continue;
        let trait: SessionTrait | undefined;
        if (kind === 'locoChange') {
          // Die neue Lok erhält wie beim Start nur mit der eingestellten Wahrscheinlichkeit eine
          // Eigenschaft (keine doppelten).
          const chance = (session.settings.traitChance ?? 100) / 100;
          if (rng() < chance) {
            const taken = new Set(session.setup.locomotives.map((l) => l.traitId));
            const options = input.traits.filter((t) => !taken.has(t.id));
            trait = options[randomInt(rng, options.length)];
          }
        }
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
          text:
            `${name(old)} in „${locationName(session, placement.locationId)}“ durch ${name(replacement)} ersetzen` +
            (trait ? `; neue Eigenschaft „${trait.name}“.` : '.') +
            ' Bestätige erst, wenn das Fahrzeug real getauscht ist.',
        };
      }
      return null;
    }
    case 'arrival': {
      const open = openLocations(session.layout);
      const sidings = open.filter((l) => l.purpose === 'siding');
      const targets = shuffle(rng, sidings.length > 0 ? sidings : open);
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
          text: `Ankunft: ${name(wagon)} kommt nach „${target.name}“ an das zufahrtferne Ende.`,
        };
      }
      return null;
    }
    case 'pickup': {
      const wagon = shuffle(rng, wagons)[0];
      if (!wagon || wagons.length <= 1) return null;
      const placement = placementOf(wagon.id);
      return {
        kind,
        change: { removeId: wagon.id },
        text: `Abholung: ${name(wagon)}${placement ? ` aus „${locationName(session, placement.locationId)}“` : ''} von der Anlage nehmen.`,
      };
    }
    case 'nightShift':
      return {
        kind,
        untilCompleted: input.completed + input.settings.durationOrders,
        text: 'Nachtschicht: Raumlicht reduzieren und die Anlagenbeleuchtung nutzen. Achte auf sichere Bedienbarkeit.',
      };
    case 'sound':
      return session.vehicles.some((v) => v.kind === 'locomotive' && v.sound)
        ? {
            kind,
            untilCompleted: input.completed + input.settings.durationOrders,
            text: `Soundbetrieb: Sound bei ${locos
              .filter((v) => v.sound)
              .map(name)
              .join(', ')} verwenden.`,
          }
        : null;
    case 'steam':
      return session.vehicles.some((v) => v.kind === 'locomotive' && v.smoke)
        ? {
            kind,
            untilCompleted: input.completed + input.settings.durationOrders,
            text: `Dampfbetrieb: Rauch bei ${locos
              .filter((v) => v.smoke)
              .map(name)
              .join(', ')} nur nach Herstellerhinweisen und mit Belüftung.`,
          }
        : null;
    case 'prototypical':
      return {
        kind,
        untilCompleted: input.completed + input.settings.durationOrders,
        text: 'Vorbildbetrieb: sanft anfahren und kuppeln, angemessene Geschwindigkeit, optional Rangierfunk.',
      };
  }
}

/** Zufälliges anwendbares Ereignis aus den gewählten Arten (null = keines anwendbar). */
export function drawEvent(input: DrawInput): SessionEvent | null {
  for (const kind of shuffle(input.rng, input.settings.kinds)) {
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
