// Unabhängige Prüfung einer Lösung (docs/Machbarkeitspruefung.md „Unabhängige Prüfung“).
//
// Spielt jede Fahrt ab dem Ausgangszustand nach und prüft dabei unabhängig vom Solver:
// - Fahrweg Stück für Stück gegen die Gleisverbindungen der Anlage und die Katalog-Fahrwege,
// - durchfahrene Abschnitte frei, keine Weiche doppelt befahren,
// - Kapazität des Zielabschnitts aus den Katalog-Fahrweglängen neu berechnet,
// - geschobene Fahrzeuge sind Wagen, gezogene Wagen hängen direkt hinter der Lok; stehen nur
//   Loks vor der Lok, machen sie Platz und bleiben im Gleis (Regel vom 15.12.2026),
// - abgestellt wird nur in Standorten (Wagen nicht auf Gleisen nur für Loks) und auf
//   Rangierpositionen (ohne Standort, der kürzeste Wagen passt hinein); anderswo ist nur ein
//   Wendehalt möglich, danach fährt genau derselbe Verband weiter, enden darf die Lösung so nicht,
// - Fahrregeln aus Lokeigenschaften sind eingehalten,
// - am Ende ist das Zielprädikat erfüllt.
import type { TrackSystem } from '../domain/track/catalog';
import { portKey, type LayoutContent, type PortRef } from '../domain/track/layout';
import { catalogItemOf } from '../domain/track/placement';
import { goalSatisfied, newlyTrappedLoco, type Goal } from '../domain/shunting/goal';
import { noRule, type MoveRule } from '../domain/shunting/rules';
import type { Move, ShuntingModel, ShuntingState } from '../domain/shunting/state';

export type ReplayResult =
  { ok: true; final: ShuntingState } | { ok: false; step: number; reason: string };

export function replay(
  content: LayoutContent,
  system: TrackSystem,
  model: ShuntingModel,
  start: ShuntingState,
  moves: readonly Move[],
  goal: Goal,
  rule: MoveRule = noRule,
): ReplayResult {
  const partner = new Map<string, PortRef>();
  for (const { a, b } of content.connections) {
    partner.set(portKey(a), b);
    partner.set(portKey(b), a);
  }
  const pieces = new Map(content.pieces.map((piece) => [piece.id, piece]));
  const segmentById = new Map(
    model.network.segments.map((segment, index) => [segment.id, { segment, index }]),
  );

  const capacity = (segmentId: string): number | null => {
    const entry = segmentById.get(segmentId);
    if (!entry) return null;
    let total = 0;
    for (const pieceId of entry.segment.pieceIds) {
      const piece = pieces.get(pieceId);
      const item = piece ? catalogItemOf(piece, system) : undefined;
      if (!piece || !item || item.routes.length !== 1 || piece.derivedPorts) return null;
      total += (item.routes[0]?.lengthMm ?? 0) - piece.clearanceMm;
    }
    return Math.max(0, Math.floor(total));
  };
  const lengthOf = (ids: readonly string[]) =>
    ids.reduce((sum, id) => sum + (model.vehicles.get(id)?.lengthMm ?? Number.NaN), 0);

  let tag = rule.initial;
  let lists = start.segments.map((list) => [...list]);
  const seen = new Set<string>();
  for (const list of lists) {
    for (const id of list) {
      if (seen.has(id) || !model.vehicles.has(id)) {
        return {
          ok: false,
          step: 0,
          reason: `Ausgangszustand enthält ${id} doppelt oder unbekannt.`,
        };
      }
      seen.add(id);
    }
  }

  const isWagon = (id: string) => model.vehicles.get(id)?.kind === 'wagon';
  // Unabhängig vom Solver: kürzester Wagen und Wendehalt (Abschnitt und Verband).
  let shortestWagon = Number.POSITIVE_INFINITY;
  for (const info of model.vehicles.values()) {
    if (info.kind === 'wagon') shortestWagon = Math.min(shortestWagon, info.lengthMm);
  }
  let turning: { index: number; ids: string[] } | null = start.turn
    ? { index: start.turn.segment, ids: [...start.turn.ids] }
    : null;

  for (const [stepIndex0, move] of moves.entries()) {
    const step = stepIndex0 + 1;
    const fail = (reason: string): ReplayResult => ({ ok: false, step, reason });
    const source = segmentById.get(move.fromSegment);
    const target = segmentById.get(move.toSegment);
    if (!source || !target || source.index === target.index) return fail('Unbekannter Abschnitt.');
    if (model.vehicles.get(move.locoId)?.kind !== 'locomotive')
      return fail('Fahrzeug ist keine Lok.');
    const list = lists[source.index] ?? [];
    const position = list.indexOf(move.locoId);
    if (position < 0) return fail('Lok steht nicht im Ausgangsabschnitt.');

    // Aufteilen in: bleibt stehen | gezogen | Lok | geschoben (jeweils in a→b-Reihenfolge).
    let stays: string[];
    let pulledIds: string[];
    let pushedIds: string[];
    if (move.exitEnd === 'b') {
      pushedIds = list.slice(position + 1);
      if (move.pulled < 0 || move.pulled > position) return fail('Zu viele Wagen angehängt.');
      pulledIds = list.slice(position - move.pulled, position);
      stays = list.slice(0, position - move.pulled);
    } else {
      pushedIds = list.slice(0, position);
      if (move.pulled < 0 || position + 1 + move.pulled > list.length)
        return fail('Zu viele Wagen angehängt.');
      pulledIds = list.slice(position + 1, position + 1 + move.pulled);
      stays = list.slice(position + 1 + move.pulled);
    }
    // Nur Loks vor der Lok: Sie machen Platz und bleiben im Gleis (gehört nicht zum Auftrag).
    if (pushedIds.length > 0 && !pushedIds.some(isWagon)) {
      stays = list.filter((id) => id !== move.locoId && !pulledIds.includes(id));
      pushedIds = [];
    }
    if ([...pushedIds, ...pulledIds].some((id) => !isWagon(id))) {
      return fail('Eine andere Lok stünde im Verband.');
    }
    const consistIds = [...pushedIds, move.locoId, ...pulledIds];
    if (
      turning &&
      (turning.index !== source.index ||
        consistIds.length !== turning.ids.length ||
        consistIds.some((id) => !turning?.ids.includes(id)))
    ) {
      return fail('Nach dem Wendehalt muss genau derselbe Verband weiterfahren.');
    }
    // Ziehbare Gruppe: zusammenhängende Wagen hinter der Lok bis zur nächsten Lok oder zum Ende.
    const behind =
      move.exitEnd === 'b' ? list.slice(0, position).reverse() : list.slice(position + 1);
    let pullable = 0;
    while (
      pullable < behind.length &&
      model.vehicles.get(behind[pullable] ?? '')?.kind === 'wagon'
    ) {
      pullable += 1;
    }
    const nextTag = rule.next(tag, { move, wagons: [...pushedIds, ...pulledIds], pullable });
    if (nextTag === null) return fail('Die Fahrt verstößt gegen eine Lokeigenschaft.');
    tag = nextTag;

    // Fahrweg prüfen.
    let port: PortRef = source.segment.ends[move.exitEnd];
    const usedJunctions = new Set<string>();
    let viaIndex = 0;
    let stepIndex = 0;
    for (let guard = 0; guard < 500; guard += 1) {
      const next = partner.get(portKey(port));
      if (!next) return fail('Fahrweg endet an einem offenen Anschluss.');
      if (
        portKey(next) === portKey(target.segment.ends[move.entryEnd]) &&
        viaIndex === move.via.length
      ) {
        if (stepIndex !== move.steps.length) return fail('Fahrweg unvollständig.');
        break;
      }
      const viaId = move.via[viaIndex];
      const via = viaId ? segmentById.get(viaId) : undefined;
      const viaEnd = via
        ? portKey(via.segment.ends.a) === portKey(next)
          ? 'a'
          : portKey(via.segment.ends.b) === portKey(next)
            ? 'b'
            : null
        : null;
      if (via && viaEnd) {
        if ((lists[via.index] ?? []).length > 0) return fail('Durchfahrener Abschnitt ist belegt.');
        port = via.segment.ends[viaEnd === 'a' ? 'b' : 'a'];
        viaIndex += 1;
        continue;
      }
      const expected = move.steps[stepIndex];
      const piece = pieces.get(next.pieceId);
      const item = piece ? catalogItemOf(piece, system) : undefined;
      if (
        !expected ||
        !piece ||
        !item ||
        expected.pieceId !== next.pieceId ||
        expected.fromPort !== next.portId
      ) {
        return fail('Fahrweg passt nicht zu den Gleisverbindungen.');
      }
      if (piece.derivedPorts) return fail('Fahrweg über nicht verifizierte Geometrie.');
      if (usedJunctions.has(piece.id)) return fail('Weiche würde doppelt befahren.');
      const valid = item.routes.some(
        (route) =>
          (route.fromPort === expected.fromPort && route.toPort === expected.toPort) ||
          (route.toPort === expected.fromPort &&
            route.fromPort === expected.toPort &&
            route.bidirectional !== false),
      );
      if (!valid)
        return fail(
          `Kein Fahrweg ${expected.fromPort}→${expected.toPort} in ${item.articleNumber}.`,
        );
      usedJunctions.add(piece.id);
      port = { pieceId: piece.id, portId: expected.toPort };
      stepIndex += 1;
    }

    // Kapazität im Ziel.
    const targetCapacity = capacity(target.segment.id);
    const targetList = lists[target.index] ?? [];
    const consistLength = lengthOf([...pushedIds, move.locoId, ...pulledIds]);
    if (targetCapacity === null || Number.isNaN(consistLength))
      return fail('Länge nicht bestimmbar.');
    if (lengthOf(targetList) + consistLength > targetCapacity)
      return fail('Zielabschnitt zu kurz.');

    // Folgezustand. consistAB ist der Verband in a→b-Reihenfolge des Ausgangsabschnitts. Fährt er
    // über das gegenüberliegende Ende ein (a→b bzw. b→a), behält er diese Reihenfolge, über das
    // gleichnamige Ende dreht sie sich um.
    const consistAB =
      move.exitEnd === 'b'
        ? [...pulledIds, move.locoId, ...pushedIds]
        : [...pushedIds, move.locoId, ...pulledIds];
    const sameDirection = move.exitEnd !== move.entryEnd;
    const placed = sameDirection ? consistAB : [...consistAB].reverse();
    const nextLists = lists.slice();
    nextLists[source.index] = stays;
    nextLists[target.index] =
      move.entryEnd === 'a' ? [...placed, ...targetList] : [...targetList, ...placed];
    lists = nextLists;
    // Darf der Verband dort stehen bleiben? Sonst ist es ein Wendehalt.
    const hasWagons = pushedIds.length + pulledIds.length > 0;
    const parks =
      target.segment.locationId !== null
        ? target.segment.wagonsAllowed || !hasWagons
        : targetCapacity >= shortestWagon;
    turning = parks ? null : { index: target.index, ids: consistIds };
  }

  if (turning) {
    return {
      ok: false,
      step: moves.length,
      reason: 'Die Lösung endet mit einem Wendehalt; dort darf nichts abgestellt werden.',
    };
  }
  const final = { segments: lists };
  // Keine Lok darf am Ende eingesperrt sein (fremde Wagen zwischen ihr und jeder Zufahrt).
  const trapped = newlyTrappedLoco(model, start, final, [
    ...new Set(moves.map((move) => move.locoId)),
  ]);
  if (trapped) {
    return {
      ok: false,
      step: moves.length,
      reason: `Lok ${trapped} wäre am Ende eingesperrt: Wagen stehen zwischen ihr und der Zufahrt.`,
    };
  }
  if (!goalSatisfied(model, final, goal)) {
    return {
      ok: false,
      step: moves.length,
      reason: 'Zielzustand nach der letzten Fahrt nicht erreicht.',
    };
  }
  return { ok: true, final };
}
