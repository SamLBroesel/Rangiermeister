// Kleine, vollständig verifizierte Testanlage: zwei Wagengleise (je 454 mm Nutzlänge) und ein
// Lokgleis (265 mm), jeweils Gerade(n) zwischen zwei Prellböcken; freigebbar. Keine Annahmen über reale Anlagen.
import type { SessionTrait, SessionVehicle } from '../../src/domain/session/session';
import { emptyContent, type LayoutContent } from '../../src/domain/track/layout';
import { addLocation, addSlot, updateLocation } from '../../src/domain/track/locations';
import { addPiece } from '../../src/domain/track/placement';
import { requireTrackSystem } from '../../src/library/trackSystems';

export const system = requireTrackSystem('maerklin-c');

function stub(
  content: LayoutContent,
  y: number,
  straights: number,
): { content: LayoutContent; ids: string[] } {
  const first = addPiece(content, system, '24188', { pose: { x: 100, y, rotationDeg: 0 } });
  let next = first.content;
  const ids = [first.pieceId];
  for (let i = 1; i < straights; i++) {
    const added = addPiece(next, system, '24188', {
      attachTo: { pieceId: ids.at(-1)!, portId: 'B' },
    });
    next = added.content;
    ids.push(added.pieceId);
  }
  const buffer = addPiece(next, system, '24977', {
    attachTo: { pieceId: ids.at(-1)!, portId: 'B' },
  });
  ids.push(buffer.pieceId);
  // Vorderer Prellbock außerhalb des Standorts, damit die Anlage keine offenen Enden hat.
  const front = addPiece(buffer.content, system, '24977', {
    attachTo: { pieceId: ids[0]!, portId: 'A' },
  });
  return { content: front.content, ids };
}

export function setupLayout(): LayoutContent {
  let content = emptyContent('Testbahnhof', { width: 1200, height: 600 });
  const a = stub(content, 100, 2);
  const b = stub(a.content, 250, 2);
  const l = stub(b.content, 400, 1);
  content = l.content;
  for (const [id, name, ids] of [
    ['LA', 'Gleis A', a.ids],
    ['LB', 'Gleis B', b.ids],
    ['LL', 'Lokgleis', l.ids],
  ] as const) {
    content = addLocation(content, name, ids, id).content;
    content = updateLocation(content, id, { accessPort: { pieceId: ids[0]!, portId: 'A' } });
  }
  for (const location of ['LA', 'LB']) {
    for (const offset of [0, 110, 220, 330])
      content = addSlot(content, location, 'wagon', offset, `${location}-${offset}`);
  }
  content = addSlot(content, 'LL', 'locomotive', 0, 'LL-0');
  content = addSlot(content, 'LL', 'locomotive', 130, 'LL-130');
  content = addSlot(content, 'LA', 'locomotive', 440, 'LA-loco');
  return content;
}

export function vehicle(
  id: string,
  kind: 'locomotive' | 'wagon',
  lengthMm: number,
  axles: number | null = 2,
): SessionVehicle {
  return {
    id,
    kind,
    name: id,
    number: '',
    operator: '',
    axles,
    lengthMm,
    vehicleType: '',
    cargo: '',
    image: null,
    coupling: 'nem362',
    sound: false,
    smoke: false,
    light: false,
  };
}

export const traits: SessionTrait[] = Array.from({ length: 5 }, (_, index) => ({
  id: `trait-${index + 1}`,
  name: `Eigenschaft ${index + 1}`,
  type: 'Positiv',
  originalText: '',
}));
