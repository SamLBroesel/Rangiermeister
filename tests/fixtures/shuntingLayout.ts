// Testanlage für das Rangiermodell (fiktiv, keine Annahme über reale Anlagen):
//
//   Prellbock ─ Ausziehgleis (n × 24188) ─ Weiche 24611 ─┬─ B: Gleis 1 (m × 24188 + Prellbock)
//                                                       └─ C: Gleis 2 (m × 24188 + Prellbock)
//
// Das Ausziehgleis ist kein Standort: Fahrzeuge dürfen dort nur zwischendurch stehen.
import { emptyContent, type LayoutContent } from '../../src/domain/track/layout';
import { addLocation, addSlot, updateLocation } from '../../src/domain/track/locations';
import { addPiece } from '../../src/domain/track/placement';
import { system } from './setupLayout';

export { system };

function chain(
  content: LayoutContent,
  from: { pieceId: string; portId: string },
  straights: number,
): { content: LayoutContent; ids: string[] } {
  let next = content;
  const ids: string[] = [];
  let attach = from;
  for (let i = 0; i < straights; i++) {
    const added = addPiece(next, system, '24188', { attachTo: attach });
    next = added.content;
    ids.push(added.pieceId);
    attach = { pieceId: added.pieceId, portId: 'B' };
  }
  const buffer = addPiece(next, system, '24977', { attachTo: attach });
  ids.push(buffer.pieceId);
  return { content: buffer.content, ids };
}

export interface ShuntingFixture {
  content: LayoutContent;
  turnoutId: string;
  headshunt: string[];
  track1: string[];
  track2: string[];
}

export function shuntingLayout(headshuntStraights = 2, trackStraights = 2): ShuntingFixture {
  let content = emptyContent('Weichenstraße', { width: 1600, height: 800 });
  const turnout = addPiece(content, system, '24611', { pose: { x: 700, y: 500, rotationDeg: 0 } });
  content = turnout.content;
  const headshunt = chain(content, { pieceId: turnout.pieceId, portId: 'A' }, headshuntStraights);
  const track1 = chain(
    headshunt.content,
    { pieceId: turnout.pieceId, portId: 'B' },
    trackStraights,
  );
  const track2 = chain(track1.content, { pieceId: turnout.pieceId, portId: 'C' }, trackStraights);
  content = track2.content;
  for (const [id, name, ids] of [
    ['G1', 'Gleis 1', track1.ids],
    ['G2', 'Gleis 2', track2.ids],
  ] as const) {
    content = addLocation(content, name, ids, id).content;
    content = updateLocation(content, id, { accessPort: { pieceId: ids[0]!, portId: 'A' } });
    for (const offset of [0, 110, 220]) {
      content = addSlot(content, id, 'wagon', offset, `${id}-${offset}`);
    }
    content = addSlot(content, id, 'locomotive', 330, `${id}-loco`);
  }
  return {
    content,
    turnoutId: turnout.pieceId,
    headshunt: headshunt.ids,
    track1: track1.ids,
    track2: track2.ids,
  };
}
