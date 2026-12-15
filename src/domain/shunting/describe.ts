// Musterlösung in Worten: jede Fahrt als Schritt mit Lok, geschobenen und gezogenen Wagen.
import type { LayoutContent } from '../track/layout';
import type { Network } from './network';
import {
  possibleMoves,
  turnSegment,
  type Move,
  type ShuntingModel,
  type ShuntingState,
} from './state';

export interface SolutionStep {
  number: number;
  text: string;
}

function sameMove(a: Move, b: Move): boolean {
  return (
    a.locoId === b.locoId &&
    a.fromSegment === b.fromSegment &&
    a.exitEnd === b.exitEnd &&
    a.pulled === b.pulled &&
    a.toSegment === b.toSegment &&
    a.entryEnd === b.entryEnd &&
    a.via.join() === b.via.join()
  );
}

/** Folgezustand einer Fahrt (null, wenn sie im Zustand nicht möglich ist). */
export function applyMove(
  model: ShuntingModel,
  state: ShuntingState,
  move: Move,
): ShuntingState | null {
  const found = possibleMoves(model, state, [move.locoId]).find((option) =>
    sameMove(option.move, move),
  );
  return found ? found.next : null;
}

export function segmentName(content: LayoutContent, network: Network, segmentId: string): string {
  const segment = network.segments[network.segmentIndex.get(segmentId) ?? -1];
  if (!segment) return segmentId;
  const location = content.locations.find((entry) => entry.id === segment.locationId);
  if (location) return `„${location.name}“`;
  const first = segment.pieceIds[0] ?? '';
  const last = segment.pieceIds.at(-1) ?? first;
  return `Abschnitt ${first === last ? first : `${first}–${last}`} (kein Standort)`;
}

function list(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} und ${names.at(-1) ?? ''}`;
}

export function describeSolution(
  content: LayoutContent,
  model: ShuntingModel,
  start: ShuntingState,
  moves: readonly Move[],
  vehicleName: (id: string) => string,
): SolutionStep[] {
  const steps: SolutionStep[] = [];
  let state = start;
  for (const [index, move] of moves.entries()) {
    const segmentIndex = model.network.segmentIndex.get(move.fromSegment) ?? -1;
    const current = state.segments[segmentIndex] ?? [];
    const position = current.indexOf(move.locoId);
    const ahead =
      move.exitEnd === 'b' ? current.slice(position + 1).reverse() : current.slice(0, position);
    // Nur Loks davor: Sie machen Platz (gehört nicht zum Auftrag) und werden nicht geschoben.
    const pushed = ahead.some((id) => model.vehicles.get(id)?.kind === 'wagon') ? ahead : [];
    const pulled =
      move.exitEnd === 'b'
        ? current.slice(position - move.pulled, position).reverse()
        : current.slice(position + 1, position + 1 + move.pulled);
    const parts = [
      `${vehicleName(move.locoId)} fährt von ${segmentName(content, model.network, move.fromSegment)} nach ${segmentName(content, model.network, move.toSegment)}`,
    ];
    if (pushed.length > 0) parts.push(`schiebt ${list(pushed.map(vehicleName))}`);
    if (pulled.length > 0) parts.push(`zieht ${list(pulled.map(vehicleName))}`);
    if (pushed.length === 0 && pulled.length === 0) parts[0] += ' (allein)';
    const next = applyMove(model, state, move);
    const turn = next !== null && turnSegment(model, next) >= 0;
    steps.push({
      number: index + 1,
      text: `${parts.join(' und ')}${turn ? ', hält dort nur zum Wenden' : ''}.`,
    });
    if (!next) break;
    state = next;
  }
  return steps;
}
