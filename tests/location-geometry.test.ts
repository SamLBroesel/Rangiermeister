import { describe, expect, it } from 'vitest';
import { emptyContent, type LayoutContent } from '../src/domain/track/layout';
import { accessOptions, locationGeometry } from '../src/domain/track/locationGeometry';
import { addLocation, updateLocation } from '../src/domain/track/locations';
import { addPiece } from '../src/domain/track/placement';
import { validateLayout } from '../src/domain/track/validation';
import { requireTrackSystem } from '../src/library/trackSystems';

const system = requireTrackSystem('maerklin-c');

/** G01–G02 gerade (je 188,3 mm), G03 Prellbock (77,5 mm). */
function stub(): LayoutContent {
  let content = addPiece(emptyContent('T', { width: 1500, height: 500 }), system, '24188', {
    pose: { x: 100, y: 200, rotationDeg: 0 },
  }).content;
  content = addPiece(content, system, '24188', {
    attachTo: { pieceId: 'G01', portId: 'B' },
  }).content;
  content = addPiece(content, system, '24977', {
    attachTo: { pieceId: 'G02', portId: 'B' },
  }).content;
  return content;
}

function withLocation(
  content: LayoutContent,
  pieceIds: string[],
  access: { pieceId: string; portId: string } | null,
) {
  const created = addLocation(content, 'Ladegleis', pieceIds, 'L1');
  return updateLocation(created.content, 'L1', { accessPort: access });
}

describe('Nutzlänge eines Standorts', () => {
  it('summiert die Fahrwege ab der Zufahrt bis zum Prellbock', () => {
    const content = withLocation(stub(), ['G03', 'G01', 'G02'], { pieceId: 'G01', portId: 'A' });
    const geometry = locationGeometry(content, system, content.locations[0]!);
    expect(geometry).toMatchObject({
      status: 'ok',
      pieceOrder: ['G01', 'G02', 'G03'],
      farEnd: 'buffer',
    });
    if (geometry.status !== 'ok') return;
    expect(geometry.lengthMm).toBeCloseTo(188.3 * 2 + 77.5, 1);
    expect(geometry.usableMm).toBe(454);
  });

  it('zieht Freihaltebereiche ab', () => {
    const base = stub();
    const content = withLocation(
      {
        ...base,
        pieces: base.pieces.map((piece) =>
          piece.id === 'G01' ? { ...piece, clearanceMm: 40 } : piece,
        ),
      },
      ['G01', 'G02', 'G03'],
      { pieceId: 'G01', portId: 'A' },
    );
    const geometry = locationGeometry(content, system, content.locations[0]!);
    expect(geometry.status === 'ok' && geometry.usableMm).toBe(414);
  });

  it('erkennt fehlende, innenliegende und lückenhafte Zufahrten', () => {
    expect(
      locationGeometry(withLocation(stub(), ['G01'], null), system, {
        ...withLocation(stub(), ['G01'], null).locations[0]!,
      }),
    ).toMatchObject({
      status: 'invalid',
      reason: 'noAccess',
    });
    const inside = withLocation(stub(), ['G01', 'G02'], { pieceId: 'G02', portId: 'A' });
    expect(locationGeometry(inside, system, inside.locations[0]!)).toMatchObject({
      reason: 'accessInside',
    });
    const gap = withLocation(stub(), ['G01', 'G03'], { pieceId: 'G01', portId: 'A' });
    expect(locationGeometry(gap, system, gap.locations[0]!)).toMatchObject({
      reason: 'notContiguous',
    });
  });

  it('lässt keine Weichen im Standort zu', () => {
    let content = addPiece(emptyContent('W', { width: 1500, height: 500 }), system, '24611', {
      pose: { x: 100, y: 200, rotationDeg: 0 },
    }).content;
    content = withLocation(content, ['G01'], { pieceId: 'G01', portId: 'A' });
    expect(locationGeometry(content, system, content.locations[0]!)).toMatchObject({
      reason: 'branching',
    });
  });

  it('meldet Standorte ohne erlaubte Fahrzeugart und fehlende Zufahrten in der Prüfung', () => {
    let content = withLocation(stub(), ['G01', 'G02', 'G03'], { pieceId: 'G01', portId: 'A' });
    content = updateLocation(content, 'L1', { allowWagons: false, allowLocomotives: false });
    const codes = validateLayout(content, system).issues.map((entry) => entry.code);
    expect(codes.filter((code) => code === 'locationNothingAllowed')).toHaveLength(1);
    const noAccess = withLocation(stub(), ['G01'], null);
    expect(validateLayout(noAccess, system).issues.map((entry) => entry.code)).toContain(
      'locationGeometry',
    );
  });
});

describe('Mögliche Zufahrten', () => {
  it('bietet nur nach außen zeigende Anschlüsse an', () => {
    const content = withLocation(stub(), ['G02', 'G03'], null);
    const options = accessOptions(content, system, content.locations[0]!);
    expect(options.map((o) => `${o.ref.pieceId}:${o.ref.portId}`)).toEqual(['G02:A']);
    expect(options[0]?.outsidePieceId).toBe('G01');
  });

  it('bietet offene Enden an, aber keine Prellböcke', () => {
    const content = withLocation(stub(), ['G01', 'G02', 'G03'], null);
    const options = accessOptions(content, system, content.locations[0]!);
    expect(options.map((o) => `${o.ref.pieceId}:${o.ref.portId}`)).toEqual(['G01:A']);
    expect(options[0]?.outsidePieceId).toBeNull();
  });
});
