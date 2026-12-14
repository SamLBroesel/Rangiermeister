// Varianten eines gewählten Auftrags aus positiven Lokeigenschaften (docs/Lokeigenschaften.md,
// Entwurf). Jede Variante ist ein neuer Auftrag: neu aufgebaut aus dem aktuellen Zustand, neu
// gelöst und per Replay geprüft. Angeboten wird nur, was mit der Lok der Eigenschaft lösbar ist.
import { createRng, drawOrder } from '../domain/random';
import type { OrderOffer, OrderParams } from '../domain/shunting/order';
import type { TraitOption } from '../domain/traits/traitRules';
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
  /** Disponent: welcher Standort des Auftrags neu gezogen wird (Index in locationSlots). */
  slot?: number;
}

export type VariantResult =
  | { status: 'ok'; variants: OrderOffer[] }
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
    default:
      return ['Standort'];
  }
};

/** Position „vorderster/hinterster/n-ter“ auf eine neue Wagenzahl übertragen. */
function samePosition(index: number, count: number, newCount: number): number | null {
  if (newCount === 0) return null;
  if (index === 0) return 0;
  if (index === count - 1) return newCount - 1;
  return index < newCount - 1 ? index : null;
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

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  return items.flatMap((item, index) =>
    permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  );
}

function variantParams(
  context: GenerationContext,
  request: VariantRequest,
): OrderParams[] | { message: string } {
  const { offer, option } = request;
  const params = offer.params;
  const slots = locationSlots(params);
  const rng = createRng(request.seed);
  const others = (used: readonly string[]) =>
    context.locationIds.filter((id) => !used.includes(id));
  const cards = (id: string) => context.locationCards.get(id) ?? 0;
  switch (option) {
    case 'flexibleCoupling': {
      if (params.family !== 'single') {
        return { message: 'Flexible Kupplung gilt für Einzeltransporte.' };
      }
      const wagons = context.sequences.get(params.source) ?? [];
      return wagons
        .map((wagon, index) => ({ ...params, wagon, index, count: wagons.length }))
        .filter((entry) => entry.wagon !== params.wagon);
    }
    case 'swapSourceTarget': {
      if (params.family !== 'single' && params.family !== 'group') {
        return { message: 'Ortskenntnis gilt für Aufträge mit Start- und Zielstandort.' };
      }
      const swapped = withLocations(context, params, [params.target, params.source]);
      return swapped ? [swapped] : { message: 'Im Zielstandort fehlen passende Wagen.' };
    }
    case 'assignLocations': {
      if (slots.length < 2) return { message: 'Der Auftrag hat nur einen Standort.' };
      return permutations(slots)
        .filter((order) => order.some((id, index) => id !== slots[index]))
        .map((order) => withLocations(context, params, order))
        .filter((entry): entry is OrderParams => entry !== null);
    }
    case 'redrawLocation': {
      const slot = request.slot ?? 0;
      if (slot < 0 || slot >= slots.length) return { message: 'Unbekannter Standort.' };
      // Neu ziehen aus dem Kartenstapel (eine Karte je Stellplatz); der erste lösbare Standort
      // gilt (siehe evaluate).
      return drawOrder(rng, others(slots), cards)
        .map((id) =>
          withLocations(
            context,
            params,
            slots.map((old, i) => (i === slot ? id : old)),
          ),
        )
        .filter((entry): entry is OrderParams => entry !== null);
    }
    case 'extraLocationChoice': {
      // Je Standort eine zusätzliche Karte ziehen; alle Kombinationen außer der ursprünglichen.
      const extra: string[] = [];
      for (let i = 0; i < slots.length; i++) {
        const pool = others([...slots, ...extra]);
        const pick = drawOrder(rng, pool, cards)[0];
        extra.push(pick ?? '');
      }
      const combos: string[][] = [[]];
      slots.forEach((original, index) => {
        const choices = extra[index] ? [original, extra[index] ?? original] : [original];
        const next: string[][] = [];
        for (const combo of combos) for (const choice of choices) next.push([...combo, choice]);
        combos.splice(0, combos.length, ...next);
      });
      return combos
        .filter((combo) => combo.some((id, index) => id !== slots[index]))
        .map((combo) => withLocations(context, params, combo))
        .filter((entry): entry is OrderParams => entry !== null);
    }
    case 'freeOrder': {
      if (params.family !== 'reverse') {
        return { message: 'Umsetzprofi gilt beim Umsortieren innerhalb eines Gleises.' };
      }
      const current = params.wagons.join(',');
      return permutations(params.wagons)
        .filter((order) => order.join(',') !== current)
        .map((targetOrder) => ({ ...params, targetOrder }));
    }
    case 'replaceOrder':
    case 'repeatOrder':
      return { message: 'Diese Eigenschaft wird gesondert behandelt.' };
  }
}

/** Gültige Varianten für die Lok der Eigenschaft (Disponent: höchstens eine, zufällig). */
export function traitVariants(request: VariantRequest): VariantResult {
  const created = createContext(request);
  if (created.status === 'invalid') return created;
  const { context } = created;

  if (request.option === 'replaceOrder') {
    const result = generateOrders({
      ...request,
      count: 1,
      difficulties: [],
      excludeSignatures: [goalSignature(request.offer.goal)],
    });
    if (result.status === 'invalid') return result;
    const offers = result.offers.map((offer) => ({
      ...offer,
      id: `${request.offer.id}-x`,
      derivedFrom: {
        fromOfferId: request.offer.id,
        traitId: request.traitId,
        option: request.option,
      },
    }));
    return offers.length > 0
      ? { status: 'ok', variants: offers }
      : { status: 'none', message: 'Kein anderer Auftrag mit Lösungsnachweis gefunden.' };
  }

  const params = variantParams(context, request);
  if (!Array.isArray(params)) return { status: 'none', message: params.message };
  const seen = new Set<string>([goalSignature(request.offer.goal)]);
  const variants: OrderOffer[] = [];
  for (const entry of params) {
    const candidate = candidateFromParams(context, entry);
    const signature = goalSignature(candidate.goal);
    if (seen.has(signature)) continue;
    seen.add(signature);
    const evaluation = evaluateCandidate(context, candidate, {
      id: `${request.offer.id}-v${variants.length + 1}`,
      seed: request.seed,
      derivedFrom: {
        fromOfferId: request.offer.id,
        traitId: request.traitId,
        option: request.option,
      },
    });
    if (evaluation.status !== 'solved') continue;
    if (!evaluation.offer.eligibleLocoIds.includes(request.locoId)) continue;
    variants.push(evaluation.offer);
    if (request.option === 'redrawLocation') break;
  }
  return variants.length > 0
    ? { status: 'ok', variants }
    : { status: 'none', message: 'Keine lösbare Variante für diese Lok gefunden.' };
}
