import { describe, expect, it } from 'vitest';
import { emptyContent } from '../src/domain/track/layout';
import {
  addLocation,
  addSlot,
  assignPieces,
  removeLocation,
  removeSlot,
  unassignPieces,
  updateLocation,
} from '../src/domain/track/locations';
import { addPiece } from '../src/domain/track/placement';
import { requireTrackSystem } from '../src/library/trackSystems';

const system = requireTrackSystem('maerklin-c');
let base = addPiece(emptyContent('T', { width: 1000, height: 500 }), system, '24188', {
  pose: { x: 100, y: 100, rotationDeg: 0 },
}).content;
base = addPiece(base, system, '24188', { attachTo: { pieceId: 'G01', portId: 'B' } }).content;

describe('Standorte', () => {
  it('legt Standorte an, ohne Gleise doppelt zu vergeben', () => {
    const first = addLocation(base, ' Ladegleis ', ['G01'], 'L1');
    const second = addLocation(first.content, 'Übergabe', ['G01', 'G02'], 'L2');
    expect(second.content.locations.map((location) => [location.name, location.pieceIds])).toEqual([
      ['Ladegleis', ['G01']],
      ['Übergabe', ['G02']],
    ]);
  });

  it('verschiebt Gleise beim Zuordnen und setzt eine betroffene Zufahrt zurück', () => {
    let content = addLocation(base, 'A', ['G01'], 'L1').content;
    content = updateLocation(content, 'L1', {
      accessPort: { pieceId: 'G01', portId: 'A' },
      capacityHint: 3,
    });
    content = addLocation(content, 'B', [], 'L2').content;
    content = assignPieces(content, 'L2', ['G01']);
    expect(content.locations[0]).toMatchObject({ pieceIds: [], accessPort: null, capacityHint: 3 });
    expect(content.locations[1]?.pieceIds).toEqual(['G01']);
    expect(unassignPieces(content, 'L2', ['G01']).locations[1]?.pieceIds).toEqual([]);
  });

  it('nummeriert Stellplätze je Standort und entfernt sie mit dem Standort', () => {
    let content = addLocation(base, 'A', ['G01', 'G02'], 'L1').content;
    content = addSlot(content, 'L1', 'wagon', 10.4, 'S1');
    content = addSlot(content, 'L1', 'wagon', 120, 'S2');
    content = addSlot(content, 'L1', 'locomotive', 250, 'S3');
    expect(content.slots.map((slot) => [slot.index, slot.offsetMm, slot.role])).toEqual([
      [1, 10, 'wagon'],
      [2, 120, 'wagon'],
      [3, 250, 'locomotive'],
    ]);
    expect(removeSlot(content, 'S1').slots.map((slot) => slot.index)).toEqual([1, 2]);
    expect(removeLocation(content, 'L1').slots).toEqual([]);
  });
});
