// Varianten eines Auftrags aus positiven Lokeigenschaften (docs/Lokeigenschaften.md,
// Entscheidungen ab 15.12.2026). Jede Variante ist ein neuer Auftrag: neu aufgebaut aus dem
// aktuellen Zustand, neu gelöst und per Replay geprüft. Angeboten wird nur, was mit der Lok der
// Eigenschaft lösbar ist; findet sich nichts, bleibt die Eigenschaft unverbraucht.
import { createRng, drawOrder, shuffle } from '../domain/random';
import type { OrderOffer, OrderParams } from '../domain/shunting/order';
import { namedWagons, type TraitOption } from '../domain/traits/traitRules';
import { goalSignature } from '../domain/shunting/goal';
import {
  candidateFromParams,
  createContext,
  evaluateCandidate,
  generateOrders,
  type GenerationContext,
  type OrderContextInput,
} from './orders';

export interface VariantRequest extends OrderContextInput {
  offer: OrderOffer;
  locoId: string;
  traitId: string;
  option: TraitOption;
  seed: number;
  /**
   * Disponent: welcher Standort neu gezogen wird (Index in locationSlots); Flexible Kupplung:
   * welcher genannte Wagen ersetzt wird (Index in namedWagons).
   */
  slot?: number;
}

export type VariantResult =
  | {
      status: 'ok';
      variants: OrderOffer[];
      /** Meisterdisponent: je Standort des Auftrags die gezogene Alternative (null = keine). */
      alternatives?: (string | null)[];
    }
  | { status: 'none'; message: string }
  | { status: 'invalid'; message: string };

/** Standorte eines Auftrags in fester Reihenfolge (für Neuzuordnung und Neuziehen). */
export function locationSlots(params: OrderParams): string[] {
  switch (params.family) {
    case 'single':
    case 'group':
      return [params.source, params.target];
    case 'swap':
      return [params.first, params.second];
    case 'reverse':
    case 'clear':
      return [params.location];
    case 'collect':
      return [...params.items.map((item) => item.source), params.target];
    case 'train':
    case 'type':
      return [params.target];
  }
}

export const slotLabels = (params: OrderParams): string[] => {
  switch (params.family) {
    case 'single':
    case 'group':
      return ['Startstandort', 'Zielstandort'];
    case 'swap':
      return ['Erster Standort', 'Zweiter Standort'];
    case 'collect':
      return [...params.items.map((_, index) => `${index + 1}. Herkunft`), 'Zielstandort'];
    case 'train':
    case 'type':
      return ['Zielstandort'];
    default:
      return ['Standort'];
  }
};

/**
 * Lage „vorderster/hinterster/n-ter“ auf eine neue Wagenzahl übertragen; gibt es die Stelle
 * nicht, die nächstgelegene vorhandene.
 */
function samePosition(index: number, count: number, newCount: number): number | null {
  if (newCount === 0) return null;
  if (index === 0) return 0;
  if (index === count - 1) return newCount - 1;
  return Math.min(index, newCount - 1);
}

/** Baut die Parameter mit anderen Standorten neu aus dem aktuellen Zustand auf. */
export function withLocations(
  context: Pick<GenerationContext, 'sequences'>,
  params: OrderParams,
  locations: readonly string[],
): OrderParams | null {
  const seq = (id: string) => context.sequences.get(id) ?? [];
  if (new Set(locations).size !== locations.length) return null;
  const [l0 = '', l1 = ''] = locations;
  switch (params.family) {
    case 'single': {
      const wagons = seq(l0);
      const index = samePosition(params.index, params.count, wagons.length);
      const wagon = index === null ? undefined : wagons[index];
      if (index === null || !wagon) return null;
      return { ...params, source: l0, target: l1, index, count: wagons.length, wagon };
    }
    case 'group': {
      const wagons = seq(l0);
      const size = params.wagons.length;
      if (wagons.length < size) return null;
      const group = params.side === 'front' ? wagons.slice(0, size) : wagons.slice(-size);
      return { ...params, source: l0, target: l1, wagons: group };
    }
    case 'swap': {
      const a = seq(l0);
      const b = seq(l1);
      const firstWagon = params.side === 'front' ? a[0] : a.at(-1);
      const secondWagon = params.side === 'front' ? b[0] : b.at(-1);
      if (!firstWagon || !secondWagon) return null;
      return { ...params, first: l0, second: l1, firstWagon, secondWagon };
    }
    case 'reverse': {
      const wagons = seq(l0);
      if (wagons.length < 2 || wagons.length > 3) return null;
      return { family: 'reverse', location: l0, wagons };
    }
    case 'clear': {
      const wagons = seq(l0);
      if (wagons.length < 1 || wagons.length > 3) return null;
      return { family: 'clear', location: l0, wagons };
    }
    case 'collect': {
      const sources = locations.slice(0, -1);
      const target = locations.at(-1) ?? '';
      const items = sources.map((source) => ({ source, wagon: seq(source)[0] ?? '' }));
      if (items.some((item) => !item.wagon)) return null;
      return { family: 'collect', target, items };
    }
    case 'train':
    case 'type':
      return { ...params, target: l0 };
  }
}

/** Einen genannten Wagen durch einen anderen ersetzen (Flexible Kupplung). */
function replaceWagon(
  context: Pick<GenerationContext, 'sequences' | 'located'>,
  params: OrderParams,
  oldId: string,
  newId: string,
): OrderParams | null {
  const swap = (ids: readonly string[]) => ids.map((id) => (id === oldId ? newId : id));
  switch (params.family) {
    case 'single': {
      const source = context.located.get(newId) ?? params.source;
      const wagons = context.sequences.get(source) ?? [];
      return {
        ...params,
        source,
        wagon: newId,
        index: wagons.indexOf(newId),
        count: wagons.length,
      };
    }
    case 'group':
    case 'train':
      return { ...params, wagons: swap(params.wagons) };
    case 'swap':
      return {
        ...params,
        firstWagon: params.firstWagon === oldId ? newId : params.firstWagon,
        secondWagon: params.secondWagon === oldId ? newId : params.secondWagon,
      };
    case 'collect':
      return {
        ...params,
        items: params.items.map((item) =>
          item.wagon === oldId ? { ...item, wagon: newId } : item,
        ),
      };
    case 'reverse':
    case 'clear':
    case 'type':
      return null;
  }
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  return items.flatMap((item, index) =>
    permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  );
}

/** Löst Parameter mit allen Loks und prüft sie; null, wenn mit der Lok nicht lösbar. */
function solvedFor(
  context: GenerationContext,
  request: VariantRequest,
  params: OrderParams,
  id: string,
  fromOfferId = request.offer.id,
): OrderOffer | null {
  const candidate = candidateFromParams(context, params);
  const evaluation = evaluateCandidate(context, candidate, {
    id,
    seed: request.seed,
    derivedFrom: { fromOfferId, traitId: request.traitId, option: request.option },
  });
  if (evaluation.status !== 'solved') return null;
  return evaluation.offer.eligibleLocoIds.includes(request.locoId) ? evaluation.offer : null;
}

const none = (message: string): VariantResult => ({ status: 'none', message });

/** Erste lösbare Variante aus einer Reihe von Ziehungen (zufälliges Neuziehen). */
function firstSolved(
  context: GenerationContext,
  request: VariantRequest,
  draws: readonly (OrderParams | null)[],
  message: string,
): VariantResult {
  const original = goalSignature(request.offer.goal);
  for (const params of draws) {
    if (!params) continue;
    if (goalSignature(candidateFromParams(context, params).goal) === original) continue;
    const offer = solvedFor(context, request, params, `${request.offer.id}-v1`);
    if (offer) return { status: 'ok', variants: [offer] };
  }
  return none(message);
}

/** Alle lösbaren Varianten (Auswahl durch den Spieler). */
function allSolved(
  context: GenerationContext,
  request: VariantRequest,
  list: readonly (OrderParams | null)[],
  message: string,
): VariantResult {
  const seen = new Set<string>([goalSignature(request.offer.goal)]);
  const variants: OrderOffer[] = [];
  for (const params of list) {
    if (!params) continue;
    const signature = goalSignature(candidateFromParams(context, params).goal);
    if (seen.has(signature)) continue;
    seen.add(signature);
    const offer = solvedFor(
      context,
      request,
      params,
      `${request.offer.id}-v${variants.length + 1}`,
    );
    if (offer) variants.push(offer);
  }
  return variants.length > 0 ? { status: 'ok', variants } : none(message);
}

/** Meisterdisponent: je Standort eine Alternative, still neu gezogen, bis eine Kombination geht. */
function extraLocationChoice(context: GenerationContext, request: VariantRequest): VariantResult {
  const params = request.offer.params;
  const slots = locationSlots(params);
  const rng = createRng(request.seed);
  const cards = (id: string) => context.locationCards.get(id) ?? 0;
  const solved = new Map<string, OrderOffer | null>();
  const solve = (combo: readonly string[]) => {
    const key = combo.join('|');
    if (!solved.has(key)) {
      const built = withLocations(context, params, combo);
      solved.set(
        key,
        built
          ? solvedFor(context, request, built, `${request.offer.id}-m${solved.size + 1}`)
          : null,
      );
    }
    return solved.get(key) ?? null;
  };
  const combos = (choices: readonly (readonly string[])[]): string[][] =>
    choices.reduce<string[][]>(
      (acc, options) => acc.flatMap((combo) => options.map((id) => [...combo, id])),
      [[]],
    );
  const alternatives: (string | null)[] = [];
  for (let index = 0; index < slots.length; index++) {
    const used = [...slots, ...alternatives.filter((id): id is string => id !== null)];
    const pool = context.locationIds.filter((id) => !used.includes(id));
    let accepted: string | null = null;
    // Höchstens sechs Ziehungen je Standort, damit die Suche kurz bleibt.
    for (const candidate of drawOrder(rng, pool, cards).slice(0, 6)) {
      const choices = slots.map((original, i) =>
        i < index
          ? [original, ...(alternatives[i] ? [alternatives[i] ?? original] : [])]
          : i === index
            ? [candidate]
            : [original],
      );
      if (combos(choices).some((combo) => solve(combo))) {
        accepted = candidate;
        break;
      }
    }
    alternatives.push(accepted);
  }
  if (alternatives.every((id) => id === null)) {
    return none('Für keinen Standort fand sich eine lösbare Alternative.');
  }
  const all = combos(
    slots.map((original, i) => [
      original,
      ...(alternatives[i] ? [alternatives[i] ?? original] : []),
    ]),
  ).filter((combo) => combo.some((id, i) => id !== slots[i]));
  const variants = all.map(solve).filter((offer): offer is OrderOffer => offer !== null);
  return variants.length > 0
    ? { status: 'ok', variants, alternatives }
    : none('Keine lösbare Kombination gefunden.');
}

/** Gültige Varianten für die Lok der Eigenschaft. */
export function traitVariants(request: VariantRequest): VariantResult {
  const created = createContext(request);
  if (created.status === 'invalid') return created;
  const { context } = created;
  const { offer, option } = request;
  const params = offer.params;
  const slots = locationSlots(params);
  const rng = createRng(request.seed);
  const derive = (variant: OrderOffer, id: string): OrderOffer => ({
    ...variant,
    id,
    derivedFrom: { fromOfferId: offer.id, traitId: request.traitId, option },
  });

  switch (option) {
    case 'flexibleCoupling': {
      const named = namedWagons(params);
      const oldId = named[request.slot ?? 0];
      if (!oldId) return none('Der Auftrag nennt keinen Wagen, der ersetzt werden kann.');
      const location = context.located.get(oldId);
      if (!location) return none('Der Wagen steht nicht in einem Standort.');
      const pool = (context.sequences.get(location) ?? []).filter((id) => !named.includes(id));
      return firstSolved(
        context,
        request,
        shuffle(rng, pool).map((id) => replaceWagon(context, params, oldId, id)),
        'Kein anderer Wagen aus diesem Gleis ergibt einen lösbaren Auftrag.',
      );
    }
    case 'redrawLocation': {
      const slot = request.slot ?? 0;
      if (slot < 0 || slot >= slots.length) return none('Unbekannter Standort.');
      const pool = context.locationIds.filter((id) => !slots.includes(id));
      const cards = (id: string) => context.locationCards.get(id) ?? 0;
      return firstSolved(
        context,
        request,
        drawOrder(rng, pool, cards).map((id) =>
          withLocations(
            context,
            params,
            slots.map((old, i) => (i === slot ? id : old)),
          ),
        ),
        'Kein anderer Standort ergibt einen lösbaren Auftrag.',
      );
    }
    case 'swapSourceTarget': {
      if (params.family !== 'single' && params.family !== 'group') {
        return none('Ortskenntnis gilt für Einzel- und Gruppentransporte.');
      }
      return firstSolved(
        context,
        request,
        [withLocations(context, params, [params.target, params.source])],
        'Getauscht ist der Auftrag mit dieser Lok nicht lösbar.',
      );
    }
    case 'assignLocations': {
      if (params.family !== 'single' && params.family !== 'group' && params.family !== 'collect') {
        return none('Taktiker gilt für Einzel-, Gruppen- und Sammelaufträge.');
      }
      return allSolved(
        context,
        request,
        permutations(slots)
          .filter((order) => order.some((id, index) => id !== slots[index]))
          .map((order) => withLocations(context, params, order)),
        'Keine andere Zuordnung ist mit dieser Lok lösbar.',
      );
    }
    case 'extraLocationChoice':
      return extraLocationChoice(context, request);
    case 'freeOrder': {
      if (params.family !== 'reverse') {
        return none('Umsetzprofi gilt beim Umsortieren innerhalb eines Gleises.');
      }
      return firstSolved(
        context,
        request,
        [{ family: 'reverse', location: params.location, wagons: params.wagons, anyOrder: true }],
        'Mit freier Reihenfolge ist der Auftrag mit dieser Lok nicht lösbar.',
      );
    }
    case 'freeTrainOrder': {
      if (params.family !== 'train') return none('Zugbildner gilt bei der Zugbildung.');
      return firstSolved(
        context,
        request,
        [{ ...params, anyOrder: true }],
        'Mit freier Reihenfolge ist der Auftrag mit dieser Lok nicht lösbar.',
      );
    }
    case 'repeatOrder': {
      // Gleiche Auftragsart und Standorte, Wagen aus dem aktuellen Zustand (gleiche Lage).
      const rebuilt = withLocations(context, params, slots);
      if (!rebuilt) return none('Mit den aktuellen Wagen lässt sich der Auftrag nicht aufbauen.');
      const solved = solvedFor(context, request, rebuilt, `${offer.id}-b`);
      return solved
        ? { status: 'ok', variants: [solved] }
        : none('Der Auftrag ist im aktuellen Zustand erfüllt oder mit dieser Lok nicht lösbar.');
    }
    case 'replaceOrder': {
      const result = generateOrders({
        ...request,
        count: 1,
        difficulties: [],
        requireLocoId: request.locoId,
        excludeSignatures: [goalSignature(offer.goal)],
      });
      if (result.status === 'invalid') return result;
      const variants = result.offers.map((entry, index) =>
        derive(entry, `${offer.id}-x${index + 1}`),
      );
      return variants.length > 0
        ? { status: 'ok', variants }
        : none('Kein anderer Auftrag mit dieser Lok und Lösungsnachweis gefunden.');
    }
    case 'redrawOffers':
      // Neue Angebote entstehen auf der Angebotsseite (Generator mit requireLocoId).
      return none('Gelungene Planung wird auf der Angebotsseite eingesetzt.');
  }
}
