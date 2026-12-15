// Auftragstexte aus strukturierten Parametern. „Vorderster“ = der Zufahrt nächste Wagen.
import type { OrderParams, Side } from '../domain/shunting/order';

export interface TextNames {
  location: (id: string) => string;
  wagon: (id: string) => string;
}

function quote(text: string): string {
  return `„${text}“`;
}

function listJoin(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} und ${items.at(-1) ?? ''}`;
}

function positionPhrase(index: number, count: number): string {
  if (count === 1) return 'den einzigen Wagen';
  if (index === 0) return 'den vordersten Wagen';
  if (index === count - 1) return 'den hintersten Wagen';
  return `den ${index + 1}. Wagen von vorn`;
}

const sideAdjective: Record<Side, string> = { front: 'vorderste', back: 'hinterste' };
const sideAdjectiveDative: Record<Side, string> = { front: 'vordersten', back: 'hintersten' };

export function orderText(params: OrderParams, names: TextNames): string {
  const loc = (id: string) => quote(names.location(id));
  switch (params.family) {
    case 'single':
      return `Bringe ${positionPhrase(params.index, params.count)} aus ${loc(params.source)} (${names.wagon(params.wagon)}) an die ${sideAdjective[params.side]} Position in ${loc(params.target)}.`;
    case 'group': {
      const amount = params.wagons.length === 2 ? 'beiden' : `${params.wagons.length}`;
      return `Bringe die ${amount} ${sideAdjectiveDative[params.side]} Wagen aus ${loc(params.source)} (${listJoin(params.wagons.map(names.wagon))}) in unveränderter Reihenfolge an die ${sideAdjectiveDative[params.targetSide]} Positionen in ${loc(params.target)}.`;
    }
    case 'swap':
      return `Tausche den ${sideAdjectiveDative[params.side]} Wagen von ${loc(params.first)} (${names.wagon(params.firstWagon)}) mit dem ${sideAdjectiveDative[params.side]} Wagen von ${loc(params.second)} (${names.wagon(params.secondWagon)}).`;
    case 'reverse':
      if (params.anyOrder) {
        return `Sortiere die ${params.wagons.length} Wagen in ${loc(params.location)} um: Jede andere Reihenfolge als bisher ist erlaubt.`;
      }
      return params.targetOrder
        ? `Sortiere die Wagen in ${loc(params.location)} um: ab der Zufahrt ${listJoin(params.targetOrder.map(names.wagon))}.`
        : `Kehre die Reihenfolge der ${params.wagons.length} Wagen in ${loc(params.location)} um.`;
    case 'clear':
      return params.wagons.length === 1
        ? `Räume ${loc(params.location)} frei: Der Wagen ${names.wagon(params.wagons[0] ?? '')} muss in einen anderen Standort.`
        : `Räume ${loc(params.location)} vollständig frei: Alle ${params.wagons.length} Wagen müssen in andere Standorte.`;
    case 'collect':
      return `Bringe ${listJoin(params.items.map((item) => `${names.wagon(item.wagon)} aus ${loc(item.source)}`))} nach ${loc(params.target)}; die Reihenfolge ist beliebig.`;
    case 'train':
      if (params.anyOrder) {
        return `Stelle in ${loc(params.target)} ab der Zufahrt die Wagen ${listJoin(params.wagons.map(names.wagon))} zusammen; die Reihenfolge ist beliebig.`;
      }
      return `Stelle in ${loc(params.target)} ab der Zufahrt die Wagen ${listJoin(params.wagons.map(names.wagon))} in genau dieser Reihenfolge zusammen.`;
    case 'type':
      return `Bringe alle Wagen der Bauart ${quote(params.vehicleType)} (${listJoin(params.wagons.map(names.wagon))}) nach ${loc(params.target)}.`;
  }
}
