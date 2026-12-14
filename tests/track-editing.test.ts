import { describe, expect, it } from 'vitest';
import { distance, oppositionError } from '../src/domain/geometry';
import { emptyContent, type LayoutContent } from '../src/domain/track/layout';
import {
  addPiece,
  applySnap,
  connectedGroup,
  detachPieces,
  findSnap,
  movePieces,
  openPorts,
  piecePorts,
  reattachPiece,
  removePieces,
  rotatePieces,
} from '../src/domain/track/placement';
import { buildTopology } from '../src/domain/track/topology';
import { validateLayout } from '../src/domain/track/validation';
import { requireTrackSystem } from '../src/library/trackSystems';

const system = requireTrackSystem('maerklin-c');
const board = { width: 2000, height: 1000 };

function start(): LayoutContent {
  return addPiece(emptyContent('Test', board), system, '24188', {
    pose: { x: 500, y: 500, rotationDeg: 0 },
  }).content;
}

describe('Gleise anlegen und einrasten', () => {
  it('setzt ein Gleis passgenau an einen offenen Anschluss und verbindet es', () => {
    const first = start();
    const { content, pieceId } = addPiece(first, system, '24188', {
      attachTo: { pieceId: 'G01', portId: 'B' },
    });
    expect(pieceId).toBe('G02');
    expect(content.connections).toEqual([
      { a: { pieceId: 'G02', portId: 'A' }, b: { pieceId: 'G01', portId: 'B' } },
    ]);
    const [, b] = piecePorts(content.pieces[0]!, system);
    const [a2] = piecePorts(content.pieces[1]!, system);
    expect(distance(b!, a2!)).toBeLessThan(0.01);
    expect(oppositionError(b!.headingDeg, a2!.headingDeg)).toBeLessThan(0.01);
  });

  it('setzt eine Weiche mit ihrem Abzweig an und richtet sie aus', () => {
    const { content } = addPiece(start(), system, '24612', {
      attachTo: { pieceId: 'G01', portId: 'B' },
      ownPortId: 'C',
    });
    expect(
      validateLayout(content, system).issues.filter((entry) => entry.code === 'connectionMismatch'),
    ).toEqual([]);
    expect(content.connections[0]?.a).toEqual({ pieceId: 'G02', portId: 'C' });
  });

  it('setzt eine Weiche reihum mit dem nächsten Anschluss an', () => {
    const { content } = addPiece(start(), system, '24612', {
      attachTo: { pieceId: 'G01', portId: 'B' },
    });
    const second = reattachPiece(content, system, 'G02');
    expect(second?.connections).toEqual([
      { a: { pieceId: 'G02', portId: 'B' }, b: { pieceId: 'G01', portId: 'B' } },
    ]);
    const third = reattachPiece(second!, system, 'G02');
    expect(third?.connections[0]?.a.portId).toBe('C');
    expect(
      validateLayout(third!, system).issues.filter((entry) => entry.code === 'connectionMismatch'),
    ).toEqual([]);
    expect(reattachPiece(start(), system, 'G01')).toBeNull();
  });

  it('verweigert Artikel ohne freigegebene Geometrie', () => {
    expect(() =>
      // 24671 (Bogenweiche) ist weiterhin nur eine Hypothese und nicht freigegeben.
      addPiece(start(), system, '24671', { pose: { x: 0, y: 0, rotationDeg: 0 } }),
    ).toThrow(/keine freigegebene Geometrie/);
  });

  it('meldet offene Enden, bis sie mit Prellböcken abgeschlossen sind', () => {
    let content = start();
    expect(
      validateLayout(content, system).issues.filter((entry) => entry.code === 'openEnd'),
    ).toHaveLength(2);
    content = addPiece(content, system, '24977', {
      attachTo: { pieceId: 'G01', portId: 'A' },
    }).content;
    content = addPiece(content, system, '24977', {
      attachTo: { pieceId: 'G01', portId: 'B' },
    }).content;
    const result = validateLayout(content, system);
    expect(result.issues.filter((entry) => entry.severity === 'error')).toEqual([]);
    expect(result.canRelease).toBe(true);
    expect(openPorts(content, system)).toEqual([]);
  });
});

describe('Gruppen bewegen', () => {
  const pair = addPiece(start(), system, '24188', {
    attachTo: { pieceId: 'G01', portId: 'B' },
  }).content;

  it('verschiebt und dreht verbundene Gleise als starre Gruppe', () => {
    const group = connectedGroup(pair, 'G02');
    expect(group).toEqual(['G01', 'G02']);
    const moved = rotatePieces(movePieces(pair, group, 100, -50), group, { x: 600, y: 450 }, 30);
    expect(
      validateLayout(moved, system).issues.filter((entry) => entry.code === 'connectionMismatch'),
    ).toEqual([]);
  });

  it('rastet eine gezogene Gruppe am nächsten offenen Anschluss ein', () => {
    const loose = addPiece(pair, system, '24188', {
      pose: { x: 890, y: 508, rotationDeg: 5 },
    }).content;
    const snap = findSnap(loose, system, ['G03']);
    expect(snap?.target.ref).toEqual({ pieceId: 'G02', portId: 'B' });
    const snapped = applySnap(loose, system, ['G03'], snap!);
    expect(snapped.connections).toHaveLength(2);
    expect(
      validateLayout(snapped, system).issues.filter((entry) => entry.code === 'connectionMismatch'),
    ).toEqual([]);
  });

  it('löst und entfernt Gleise samt Verbindungen und Standortbezug', () => {
    const withLocation = {
      ...pair,
      locations: [
        {
          id: 'L1',
          name: 'Gleis 1',
          pieceIds: ['G01', 'G02'],
          accessPort: { pieceId: 'G02', portId: 'B' },
          capacityHint: 2,
          imageKey: null,
        },
      ],
    };
    expect(detachPieces(pair, ['G02']).connections).toEqual([]);
    const removed = removePieces(withLocation, ['G02']);
    expect(removed.pieces.map((piece) => piece.id)).toEqual(['G01']);
    expect(removed.connections).toEqual([]);
    expect(removed.locations[0]?.pieceIds).toEqual(['G01']);
    expect(removed.locations[0]?.accessPort).toBeNull();
  });
});

describe('Topologie', () => {
  it('erzeugt je Weichenfahrweg eine Kante mit Stellung und Länge', () => {
    let content = start();
    content = addPiece(content, system, '24612', {
      attachTo: { pieceId: 'G01', portId: 'B' },
    }).content;
    const topology = buildTopology(content, system);
    const switchEdges = topology.edges.filter((edge) => edge.pieceId === 'G02');
    expect(switchEdges.map((edge) => edge.requiredState).sort()).toEqual(['right', 'straight']);
    expect(topology.switches).toEqual([
      { pieceId: 'G02', articleNumber: '24612', states: ['straight', 'right'] },
    ]);
    expect(topology.edges.find((edge) => edge.pieceId === 'G01')?.lengthMm).toBeCloseTo(188.3);
  });
});

describe('Validierung von Standorten', () => {
  it('erkennt leere, doppelte und überlappende Standorte', () => {
    const content: LayoutContent = {
      ...start(),
      locations: [
        {
          id: 'L1',
          name: 'Ladegleis',
          pieceIds: ['G01'],
          accessPort: null,
          capacityHint: 2,
          imageKey: null,
        },
        {
          id: 'L2',
          name: 'ladegleis',
          pieceIds: ['G01'],
          accessPort: null,
          capacityHint: 2,
          imageKey: null,
        },
        {
          id: 'L3',
          name: 'Leer',
          pieceIds: [],
          accessPort: null,
          capacityHint: null,
          imageKey: null,
        },
      ],
    };
    const codes = validateLayout(content, system).issues.map((entry) => entry.code);
    expect(codes).toContain('pieceInTwoLocations');
    expect(codes).toContain('duplicateLocationName');
    expect(codes).toContain('locationEmpty');
    expect(codes).toContain('noLocomotiveSlot');
  });
});
