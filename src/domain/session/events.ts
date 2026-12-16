// Betriebsbedingungen und Ereignisse (docs/Betriebsbedingungen.md). Optional, standardmäßig aus.
// Auslösung (15.12.2026): zufällig mit einstellbarer Wahrscheinlichkeit, wahlweise zu Beginn und
// nach jedem erledigten Auftrag. Der Wurf ist je Betriebstag und Stand fest (Neuladen würfelt
// nicht neu). Welches Ereignis kommt, bestimmen die Häufigkeiten je Art (aus, selten, normal,
// häufig = Gewicht 0, 1, 2, 4), gepflegt unter Einstellungen für alle Betriebstage.
// Ein Ereignis wird vorgeschlagen und wirkt erst nach Bestätigung durch den Spieler (reale
// Umsetzung). Kein Ereignis während eines offenen Auftrags. Nicht anwendbare Ereignisse werden
// übersprungen. Ereignisse, die Fahrzeuge ändern, erhöhen die Zustandsrevision und machen damit
// alte Lösungen ungültig. Bedingungen gelten je Ereignis für den nächsten Auftrag oder zufällig
// für 1–3 erledigte Aufträge. Wirkungen auf die Auftragssuche (Lokvorgaben, Einzelfahrten,
// ruhende Malus-Eigenschaften) fasst eventOrderRules zusammen; der Generator berücksichtigt sie.
// Erweiterung vom 16.12.2026: 15 weitere Ereignisse (docs/Betriebsbedingungen.md).
import {
  frequencies,
  frequencyLabels,
  frequencyWeights,
  normalizeFrequencies,
  weightedOrder,
  type Frequency,
} from '../frequency';
import { createRng, randomInt, seedFrom, shuffle, type Rng } from '../random';
import {
  drawTraits,
  locationCardCounts,
  maxWagonShare,
  traitPool,
  weightedTraits,
} from '../setup/positions';
import type { ShuntingModel } from '../shunting/state';
import { locationSequence, stateFromPlacements } from '../shunting/state';
import type { TrackSystem } from '../track/catalog';
import { locationAllows, openLocations } from '../track/locations';
import type {
  Placement,
  Session,
  SessionLocomotive,
  SessionTrait,
  SessionVehicle,
} from './session';

/** 'prototypical' (Vorbildbetrieb) entfiel am 16.12.2026; bleibt nur für alte Historien lesbar. */
export type EventKind =
  | 'locoChange'
  | 'wagonChange'
  | 'arrival'
  | 'pickup'
  | 'nightShift'
  | 'sound'
  | 'steam'
  | 'overhaul'
  | 'quietNight'
  | 'warningSignal'
  | 'crawl'
  | 'manualUncoupling'
  | 'locoDamage'
  | 'inspection'
  | 'disruption'
  | 'overheating'
  | 'singleWagons'
  | 'tidy'
  | 'serviced'
  | 'handSwap'
  | 'vintage'
  | 'modern'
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
  'overhaul',
  'quietNight',
  'warningSignal',
  'crawl',
  'manualUncoupling',
  'locoDamage',
  'inspection',
  'disruption',
  'overheating',
  'singleWagons',
  'tidy',
  'serviced',
  'handSwap',
  'vintage',
  'modern',
];

export const eventLabels: Record<EventKind, string> = {
  locoChange: 'Lokwechsel',
  wagonChange: 'Wagenwechsel',
  arrival: 'Ankunft',
  pickup: 'Abholung',
  nightShift: 'Nachtschicht',
  sound: 'Lärmbelästigung',
  steam: 'Dampfbetrieb',
  overhaul: 'Generalüberholung',
  quietNight: 'Nachtruhe',
  warningSignal: 'Warnsignal',
  crawl: 'Schleichfahrt',
  manualUncoupling: 'Handarbeit',
  locoDamage: 'Lokschaden',
  inspection: 'Inspektion',
  disruption: 'Betriebsstörung',
  overheating: 'Überhitzung',
  singleWagons: 'Einzelgänger',
  tidy: 'Ordnung muss sein',
  serviced: 'Frisch gewartet',
  handSwap: 'Lokführerwechsel',
  vintage: 'Oldtimer-Treffen',
  modern: 'Modernisierung',
  prototypical: 'Vorbildbetrieb',
};

/** Kurzer Text zur Bedeutung je Ereignisart (Einstellungen). */
export const eventDescriptions: Record<DrawableEventKind, string> = {
  locoChange: 'Eine Lok wird gegen eine andere verfügbare Lok getauscht.',
  wagonChange: 'Ein Wagen wird gegen einen anderen verfügbaren Wagen getauscht.',
  arrival: 'Ein Wagen kommt neu auf der Anlage an.',
  pickup: 'Ein Wagen wird von der Anlage abgeholt.',
  nightShift: 'Alle Loks und die Anlagenbeleuchtung fahren mit Licht.',
  sound: 'Der Lok-Sound wird eingeschaltet.',
  steam: 'Der Rauchgenerator der Lok wird eingeschaltet.',
  overhaul: 'Alle Lok-Eigenschaften werden neu zugelost.',
  quietNight: 'Beim nächsten Auftrag ist der Sound der Lok aus.',
  warningSignal: 'Vor jeder Abfahrt Signalhorn oder Dampfpfeife betätigen.',
  crawl: 'Den nächsten Auftrag nur im Schritttempo fahren.',
  manualUncoupling: 'Beim nächsten Auftrag keine digitale Entkupplung verwenden.',
  locoDamage: 'Eine Lok fällt für einige Aufträge im Lokschuppen aus.',
  inspection: 'Eine Lok muss vor dem nächsten Auftrag in den Lokschuppen.',
  disruption: 'Der nächste Auftrag muss mit einer anderen Lok als der letzten gefahren werden.',
  overheating: 'Die Lok des letzten Auftrags setzt für einen Auftrag aus.',
  singleWagons: 'Beim nächsten Auftrag dürfen Wagen nur einzeln bewegt werden.',
  tidy: 'Alle Wagen am Zielstandort müssen am Ende zusammengekuppelt sein.',
  serviced: 'Negative Eigenschaften der Loks ruhen für den nächsten Auftrag.',
  handSwap: 'Den nächsten Auftrag mit der anderen Hand am Fahrregler fahren.',
  vintage: 'Der nächste Auftrag muss mit der ältesten verfügbaren Lok gefahren werden.',
  modern: 'Der nächste Auftrag muss mit der modernsten verfügbaren Lok gefahren werden.',
};

const atmospheric: ReadonlySet<EventKind> = new Set([
  'nightShift',
  'sound',
  'steam',
  'quietNight',
  'warningSignal',
  'crawl',
  'manualUncoupling',
  'tidy',
  'handSwap',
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
  // Erweiterung 16.12.2026: Vorgabe normal, tiefe Eingriffe selten.
  overhaul: 'rare',
  quietNight: 'normal',
  warningSignal: 'normal',
  crawl: 'normal',
  manualUncoupling: 'normal',
  locoDamage: 'rare',
  inspection: 'normal',
  disruption: 'normal',
  overheating: 'normal',
  singleWagons: 'normal',
  tidy: 'normal',
  serviced: 'normal',
  handSwap: 'normal',
  vintage: 'normal',
  modern: 'normal',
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
  /** Lok fährt in den Lokschuppen (an das zufahrtnahe Ende). */
  move?: { vehicleId: string; locationId: string };
  /** Generalüberholung: neu zugeloste Eigenschaften aller Loks. */
  overhaul?: { locomotives: SessionLocomotive[]; traits: SessionTrait[] };
}

/** Wirkung eines Ereignisses auf die Auftragssuche, solange es gilt. */
export interface EventEffect {
  /** Nur diese Loks dürfen Aufträge fahren. */
  onlyLocoIds?: string[];
  /** Diese Loks setzen aus. */
  excludedLocoIds?: string[];
  /** Wagen nur einzeln bewegen. */
  singleWagons?: boolean;
  /** Negative Eigenschaften aller Loks ruhen. */
  suspendMalus?: boolean;
}

/** Zusammengefasste Vorgaben aktiver Ereignisse für den Auftragsgenerator. */
export interface EventOrderRules {
  /** Loks, die nicht fahren dürfen, mit Grund. */
  excludedLocos: { locoId: string; reason: string }[];
  /** Wagen nur einzeln bewegen (Einzelgänger). */
  singleWagons: boolean;
  /** Loks, deren Eigenschaft ruht (Frisch gewartet). */
  suspendedTraitLocoIds: string[];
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
  effect?: EventEffect;
  text: string;
  proposedAt: string;
}

/** Braucht die Bestätigung eine reale Änderung an der Anlage (Fahrzeuge tauschen, Lok fahren)? */
export function needsRealChange(event: Pick<SessionEvent, 'change'>): boolean {
  const change = event.change;
  return (
    change !== undefined &&
    (change.add !== undefined || change.removeId !== undefined || change.move !== undefined)
  );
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

/** Aktive Bedingungen beim aktuellen Stand. */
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

/** Loks, die nach den Wirkungen aktiver Ereignisse (und optional einer weiteren) fahren dürfen. */
export function availableLocoIds(
  session: Session,
  events: readonly SessionEvent[],
  completed: number,
  extra?: EventEffect,
): string[] {
  const effects = activeConditions(events, completed).flatMap((event) =>
    event.effect ? [event.effect] : [],
  );
  if (extra) effects.push(extra);
  return session.setup.locomotives
    .map((entry) => entry.vehicleId)
    .filter((id) =>
      effects.every(
        (effect) =>
          !(effect.excludedLocoIds ?? []).includes(id) &&
          (effect.onlyLocoIds === undefined || effect.onlyLocoIds.includes(id)),
      ),
    );
}

/** Vorgaben aktiver Ereignisse für die Auftragssuche (Lokvorgaben, Einzelfahrten, Malus ruht). */
export function eventOrderRules(
  session: Session,
  events: readonly SessionEvent[],
  completed: number,
): EventOrderRules {
  const vehicleName = (id: string) => session.vehicles.find((v) => v.id === id)?.name ?? id;
  const locoIds = session.setup.locomotives.map((entry) => entry.vehicleId);
  const excluded = new Map<string, string>();
  let singleWagons = false;
  let suspendMalus = false;
  for (const event of activeConditions(events, completed)) {
    const effect = event.effect;
    if (!effect) continue;
    const label = eventLabels[event.kind];
    for (const id of effect.excludedLocoIds ?? []) {
      if (!excluded.has(id)) excluded.set(id, `Ereignis „${label}“: Diese Lok setzt aus.`);
    }
    const only = effect.onlyLocoIds;
    if (only) {
      for (const id of locoIds) {
        if (!only.includes(id) && !excluded.has(id)) {
          excluded.set(
            id,
            `Ereignis „${label}“: Es fährt ${only.map(vehicleName).join(' oder ')}.`,
          );
        }
      }
    }
    singleWagons ||= effect.singleWagons === true;
    suspendMalus ||= effect.suspendMalus === true;
  }
  const malus = new Set(session.traits.filter((t) => t.type === 'Negativ').map((t) => t.id));
  return {
    excludedLocos: [...excluded].map(([locoId, reason]) => ({ locoId, reason })),
    singleWagons,
    suspendedTraitLocoIds: suspendMalus
      ? session.setup.locomotives
          .filter((entry) => malus.has(entry.traitId))
          .map((entry) => entry.vehicleId)
      : [],
  };
}

/** Kurzer, stabiler Schlüssel der Vorgaben (für zwischengespeicherte Angebote). */
export function eventOrderRulesKey(rules: EventOrderRules): string {
  const excluded = rules.excludedLocos.map((entry) => entry.locoId).sort();
  if (excluded.length === 0 && !rules.singleWagons && rules.suspendedTraitLocoIds.length === 0) {
    return '';
  }
  return `ev:${excluded.join(',')}:${rules.singleWagons ? 1 : 0}:${[...rules.suspendedTraitLocoIds].sort().join(',')}`;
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
  /** Lok des zuletzt erledigten Auftrags (null zu Beginn). */
  lastLocoId?: string | null;
  /** Kann die Lok allein in diesen Standort fahren? Fehlt = wird angenommen. */
  canReach?: (vehicleId: string, locationId: string) => boolean;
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

/** Lokschuppen des Betriebstags (ohne abgewählte). */
function engineSheds(session: Session) {
  return openLocations(session.layout).filter((location) => location.purpose === 'engineShed');
}

/** Digitale Entkupplung möglich (fernbedienbare Kupplung an einem Fahrzeug)? */
const remoteCouplings: ReadonlySet<string> = new Set(['digital', 'telex']);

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
  const events = session.events ?? [];
  const activeKinds = new Set(activeConditions(events, input.completed).map((e) => e.kind));
  // Eine Bedingung, die schon gilt, wird nicht erneut gezogen.
  if (activeKinds.has(kind)) return null;
  const nextOrder = input.completed + 1;
  const fits = (effect: EventEffect) =>
    availableLocoIds(session, events, input.completed, effect).length > 0;
  const last = locos.find((v) => v.id === input.lastLocoId);
  const shedFor = (loco: SessionVehicle) => {
    const sheds = engineSheds(session);
    const current = placementOf(loco.id)?.locationId;
    if (sheds.some((shed) => shed.id === current)) return { already: true as const };
    const shed = shuffle(rng, sheds).find(
      (location) =>
        capacityOf(model, location.id) - usedIn(session, location.id) >= loco.lengthMm &&
        (input.canReach?.(loco.id, location.id) ?? true),
    );
    return shed ? { already: false as const, shed } : null;
  };
  const yearOf = (id: string) =>
    session.vehicles.find((v) => v.id === id)?.buildYear ??
    fleet.find((v) => v.id === id)?.buildYear ??
    null;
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
      return locos.some((v) => v.sound) && !activeKinds.has('quietNight')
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
    case 'overhaul': {
      // Wie bei der Aufstellung: eingeschaltete Gruppen, Häufigkeiten, Wahrscheinlichkeit.
      const options = {
        bonusTraits: session.settings.bonusTraits ?? true,
        malusTraits: session.settings.malusTraits ?? true,
        traitChance: session.settings.traitChance ?? 100,
      };
      const entries = session.setup.locomotives;
      if (entries.length === 0 || options.traitChance <= 0) return null;
      if (traitPool(input.traits, options, input.traitFrequencies).length === 0) return null;
      const locomotives = drawTraits(
        rng,
        entries.map((entry) => entry.vehicleId),
        input.traits,
        options,
        input.traitFrequencies,
      );
      const traits = input.traits.filter((t) => locomotives.some((l) => l.traitId === t.id));
      const list = locomotives
        .map((entry) => {
          const vehicle = session.vehicles.find((v) => v.id === entry.vehicleId);
          const trait = traits.find((t) => t.id === entry.traitId);
          return `${vehicle ? name(vehicle) : entry.vehicleId}: ${trait ? `„${trait.name}“` : 'keine'}`;
        })
        .join(', ');
      return {
        kind,
        change: { overhaul: { locomotives, traits } },
        text: `Generalüberholung: Alle Lok-Eigenschaften werden neu zugelost – ${list}.`,
      };
    }
    case 'quietNight':
      // Gegenstück zur Lärmbelästigung; nicht, solange diese gilt.
      return locos.some((v) => v.sound) && !activeKinds.has('sound')
        ? {
            kind,
            untilCompleted: nextOrder,
            text: 'Nachtruhe: Beim nächsten Auftrag wird der Sound der Lok ausgeschaltet.',
          }
        : null;
    case 'warningSignal':
      return locos.some((v) => v.sound)
        ? {
            kind,
            untilCompleted: conditionUntil(input),
            text: 'Warnsignal: Vor jeder Abfahrt das Signalhorn oder die Dampfpfeife betätigen.',
          }
        : null;
    case 'crawl':
      return {
        kind,
        untilCompleted: nextOrder,
        text: 'Schleichfahrt: Den nächsten Auftrag ausschließlich im Schritttempo fahren (Rangiergang an).',
      };
    case 'manualUncoupling':
      return session.vehicles.some((v) => remoteCouplings.has(v.coupling))
        ? {
            kind,
            untilCompleted: nextOrder,
            text: 'Handarbeit: Beim nächsten Auftrag darf keine digitale Entkupplungsfunktion verwendet werden.',
          }
        : null;
    case 'locoDamage': {
      // Die Lok des letzten Auftrags muss in den Lokschuppen und fällt 1–3 Aufträge aus.
      if (!last) return null;
      const effect: EventEffect = { excludedLocoIds: [last.id] };
      if (!fits(effect)) return null;
      const target = shedFor(last);
      if (!target) return null;
      const until = conditionUntil(input);
      const orders = until - input.completed;
      const duration = orders === 1 ? 'den nächsten Auftrag' : `die nächsten ${orders} Aufträge`;
      if (target.already) {
        return {
          kind,
          untilCompleted: until,
          effect,
          text: `Lokschaden: ${name(last)} bleibt im Lokschuppen und fällt für ${duration} aus. Die übrigen Loks übernehmen.`,
        };
      }
      return {
        kind,
        untilCompleted: until,
        effect,
        change: { move: { vehicleId: last.id, locationId: target.shed.id } },
        text: `Lokschaden: ${name(last)} muss in den Lokschuppen „${target.shed.name}“ und fällt für ${duration} aus. Die übrigen Loks übernehmen. Erst bestätigen, wenn die Lok im Lokschuppen steht.`,
      };
    }
    case 'inspection': {
      // Die Lok des letzten Auftrags fährt in den Lokschuppen und dann den nächsten Auftrag.
      if (!last) return null;
      const effect: EventEffect = { onlyLocoIds: [last.id] };
      if (!fits(effect)) return null;
      const target = shedFor(last);
      if (!target || target.already) return null;
      return {
        kind,
        untilCompleted: nextOrder,
        effect,
        change: { move: { vehicleId: last.id, locationId: target.shed.id } },
        text: `Inspektion: ${name(last)} muss vor dem nächsten Auftrag den Lokschuppen „${target.shed.name}“ aufsuchen und fährt danach auch den nächsten Auftrag. Erst bestätigen, wenn die Lok im Lokschuppen steht.`,
      };
    }
    case 'disruption':
    case 'overheating': {
      if (!last) return null;
      const effect: EventEffect = { excludedLocoIds: [last.id] };
      if (!fits(effect)) return null;
      return {
        kind,
        untilCompleted: nextOrder,
        effect,
        text:
          kind === 'disruption'
            ? `Betriebsstörung: Der nächste Auftrag muss mit einer anderen Lok als ${name(last)} ausgeführt werden.`
            : `Überhitzung: ${name(last)} setzt für einen Auftrag aus.`,
      };
    }
    case 'singleWagons':
      return {
        kind,
        untilCompleted: nextOrder,
        effect: { singleWagons: true },
        text: 'Einzelgänger: Beim nächsten Auftrag dürfen Wagen nur einzeln bewegt werden.',
      };
    case 'tidy':
      return {
        kind,
        untilCompleted: nextOrder,
        text: 'Ordnung muss sein: Alle Wagen am Zielstandort müssen nach Abschluss des Auftrags zusammengekuppelt sein.',
      };
    case 'serviced': {
      const malus = new Set(session.traits.filter((t) => t.type === 'Negativ').map((t) => t.id));
      return session.setup.locomotives.some((entry) => malus.has(entry.traitId))
        ? {
            kind,
            untilCompleted: nextOrder,
            effect: { suspendMalus: true },
            text: 'Frisch gewartet: Die negativen Eigenschaften aller Loks werden für den nächsten Auftrag ausgesetzt.',
          }
        : null;
    }
    case 'handSwap':
      return {
        kind,
        untilCompleted: nextOrder,
        text: 'Lokführerwechsel: Den nächsten Auftrag mit der anderen Hand am Fahrregler ausführen.',
      };
    case 'vintage':
    case 'modern': {
      // Unter den verfügbaren Loks mit bekanntem Baujahr; mindestens zwei verschiedene Jahre.
      const dated = availableLocoIds(session, events, input.completed).flatMap((id) => {
        const year = yearOf(id);
        return year === null ? [] : [{ id, year }];
      });
      const years = dated.map((entry) => entry.year);
      if (dated.length < 2 || Math.min(...years) === Math.max(...years)) return null;
      const wanted = kind === 'vintage' ? Math.min(...years) : Math.max(...years);
      const chosen = dated.filter((entry) => entry.year === wanted).map((entry) => entry.id);
      const names = chosen
        .map((id) => session.vehicles.find((v) => v.id === id))
        .flatMap((v) => (v ? [name(v)] : []))
        .join(' oder ');
      return {
        kind,
        untilCompleted: nextOrder,
        effect: { onlyLocoIds: chosen },
        text:
          kind === 'vintage'
            ? `Oldtimer-Treffen: Für den nächsten Auftrag die älteste verfügbare Lok verwenden: ${names} (Baujahr ${wanted}).`
            : `Modernisierung: Für den nächsten Auftrag die modernste verfügbare Lok verwenden: ${names} (Baujahr ${wanted}).`,
      };
    }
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
  if (change.move) {
    // Lok fährt in den Lokschuppen: dort an das zufahrtnahe Ende.
    const { vehicleId, locationId } = change.move;
    for (const [id, list] of sequences)
      sequences.set(
        id,
        list.filter((v) => v !== vehicleId),
      );
    sequences.set(locationId, [vehicleId, ...(sequences.get(locationId) ?? [])]);
  }
  if (change.overhaul) {
    locomotives = change.overhaul.locomotives;
    traits = change.overhaul.traits;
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
