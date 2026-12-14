// DKW 24624: praktische Prüfung durch den Anwender (14.12.2026) plus automatisierte Prüfung von
// Geometrie (GLP-Referenzdaten), allen Fahrwegen und Schaltstellungen, Netz und Solver.
import { beforeAll, describe, expect, it } from 'vitest';
import timesaverRaw from '../data/example-layouts/timesaver/layout-glp-import.json';
import catalog from '../data/track-systems/maerklin-c/catalog.json';
import protocol from '../data/track-systems/maerklin-c/validation/24624-practical-validation.json';
import referenceData from '../data/track-systems/maerklin-c/validation/reference-data.json';
import { distance, normalizeDeg, oppositionError } from '../src/domain/geometry';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, stateFromPlacements } from '../src/domain/shunting/state';
import type { Goal } from '../src/domain/shunting/goal';
import type { Placement } from '../src/domain/session/session';
import { isVerifiedGeometry } from '../src/domain/track/catalog';
import { importGlpLayout } from '../src/domain/track/glpImport';
import { verifyAgainstGroup, type GlpReferenceGroup } from '../src/domain/track/glpVerification';
import { emptyContent, type LayoutContent } from '../src/domain/track/layout';
import { addLocation, updateLocation } from '../src/domain/track/locations';
import { addPiece, piecePorts } from '../src/domain/track/placement';
import { buildTopology } from '../src/domain/track/topology';
import { validateLayout } from '../src/domain/track/validation';
import { requireTrackSystem } from '../src/library/trackSystems';
import { replay } from '../src/solver/replay';
import { solve } from '../src/solver/solver';
import { vehicle } from './fixtures/setupLayout';

const system = requireTrackSystem('maerklin-c');
const dkw = system.byArticle.get('24624');
if (!dkw) throw new Error('DKW 24624 fehlt im Katalog');
// Statusfelder stehen nur in der Katalogdatei (das Laufzeitschema übernimmt sie nicht).
const raw = catalog.items.find((item) => item.articleNumber === '24624') as unknown as Record<
  string,
  unknown
>;

/** Vom Anwender bestätigte Schaltlogik (14.12.2026). */
const confirmed = {
  straight: [
    ['A', 'D'],
    ['B', 'C'],
  ],
  curve: [
    ['A', 'C'],
    ['B', 'D'],
  ],
} as const;
const allRoutes = [...confirmed.straight, ...confirmed.curve];
const pairKey = (a: string, b: string) => [a, b].sort().join('-');

/** Exit-Anschluss bei Einfahrt über `entry` in Stellung `state` (null = gesperrt). */
function exitFor(entry: string, state: string): string | null {
  const exits = dkw!.routes
    .filter((route) => route.requiredState === state)
    .flatMap((route) =>
      route.fromPort === entry
        ? [route.toPort]
        : route.toPort === entry && route.bidirectional !== false
          ? [route.fromPort]
          : [],
    );
  expect(exits.length).toBeLessThanOrEqual(1);
  return exits[0] ?? null;
}

describe('DKW 24624 – Katalog und Prüfprotokoll', () => {
  it('ist vollständig freigegeben und als praktische Prüfung des Anwenders dokumentiert', () => {
    expect(raw.renderingVerified).toBe(true);
    expect(raw.routingVerified).toBe(true);
    expect(raw.geometryVerified).toBe(true);
    expect(raw.solverTested).toBe(true);
    expect(dkw!.solverEnabled).toBe(true);
    expect(isVerifiedGeometry(dkw!)).toBe(true);
    const practical = raw.practicalValidation as {
      date: string;
      source: string;
      checks: { description: string; passed: boolean }[];
    };
    expect(practical.date).toBe('2026-12-14');
    expect(practical.source).toBe('user-confirmation');
    expect(practical.checks.every((check) => check.passed)).toBe(true);
    expect(practical.checks.map((check) => check.description)).toEqual(
      expect.arrayContaining(['Grafische Darstellung', 'Kreuzungsstellung A ↔ D']),
    );
    // Protokolldatei und Katalog stimmen überein.
    expect(protocol.checks).toEqual(practical.checks);
    expect(protocol.date).toBe(practical.date);
  });
});

describe('DKW 24624 – Fahrwege und Schaltstellungen', () => {
  it('hat genau die vier bestätigten Fahrwege, alle bidirektional', () => {
    expect(dkw!.routes).toHaveLength(4);
    expect(dkw!.routes.map((route) => pairKey(route.fromPort, route.toPort)).sort()).toEqual(
      allRoutes.map(([a, b]) => pairKey(a, b)).sort(),
    );
    for (const route of dkw!.routes) expect(route.bidirectional).toBe(true);
    // Keine Fahrwege zwischen Anschlüssen derselben Seite.
    const keys = dkw!.routes.map((route) => pairKey(route.fromPort, route.toPort));
    expect(keys).not.toContain('A-B');
    expect(keys).not.toContain('C-D');
  });

  it('Kreuzungsstellung: A ↔ D und B ↔ C; Abzweigstellung: A ↔ C und B ↔ D', () => {
    for (const [state, pairs] of Object.entries(confirmed)) {
      const inState = dkw!.routes
        .filter((route) => route.requiredState === state)
        .map((route) => pairKey(route.fromPort, route.toPort))
        .sort();
      expect(inState).toEqual(pairs.map(([a, b]) => pairKey(a, b)).sort());
    }
    expect(new Set(dkw!.routes.map((route) => route.requiredState))).toEqual(
      new Set(['straight', 'curve']),
    );
  });

  it('in jeder Stellung genau ein Ausgang je Einfahrt, nicht dazugehörige Fahrwege gesperrt', () => {
    const table: Record<string, Record<string, string>> = {
      straight: { A: 'D', D: 'A', B: 'C', C: 'B' },
      curve: { A: 'C', C: 'A', B: 'D', D: 'B' },
    };
    for (const [state, exits] of Object.entries(table)) {
      for (const entry of ['A', 'B', 'C', 'D']) {
        expect(exitFor(entry, state)).toBe(exits[entry]);
      }
    }
    // Je Stellung sind die Fahrwege anschlussdisjunkt (gleichzeitig befahrbar, kein Konflikt).
    for (const pairs of Object.values(confirmed)) {
      expect(new Set(pairs.flat()).size).toBe(4);
    }
  });

  it('Mittellinien beginnen und enden an den Anschlüssen, tangential und mit passender Länge', () => {
    const port = (id: string) => dkw!.connections.find((candidate) => candidate.id === id)!;
    for (const route of dkw!.routes) {
      const line = route.centerline!.map(([x, y]) => ({ x, y }));
      const from = port(route.fromPort);
      const to = port(route.toPort);
      expect(distance(line[0]!, from)).toBeLessThan(0.01);
      expect(distance(line.at(-1)!, to)).toBeLessThan(0.01);
      // Richtung am Anschluss: gegen die nach außen zeigende Anschlussrichtung.
      const heading = (a: { x: number; y: number }, b: { x: number; y: number }) =>
        normalizeDeg((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
      const startTangent = heading(line[0]!, line[1]!);
      const endTangent = heading(line.at(-2)!, line.at(-1)!);
      // Bei Polylinien liegt die erste Sehne um den halben Teilungswinkel daneben (< 1°).
      expect(oppositionError(startTangent, from.headingDeg)).toBeLessThan(1);
      // Am Ziel zeigt die Fahrtrichtung mit der Anschlussrichtung nach außen.
      expect(oppositionError(endTangent, to.headingDeg + 180)).toBeLessThan(1);
      let length = 0;
      for (let i = 1; i < line.length; i++) length += distance(line[i - 1]!, line[i]!);
      expect(Math.abs(length - route.lengthMm)).toBeLessThan(0.2);
    }
  });
});

describe('DKW 24624 – Anschlussgeometrie gegen GLP-Referenzdaten', () => {
  it('Timesaver: alle vier Verbindungen der DKW passen auf unter 1 mm und 0,5°', () => {
    const { content, report } = importGlpLayout(timesaverRaw, system);
    expect(report.hypothesisPieceIds).toEqual([]);
    const [fit] = report.fits;
    expect(fit?.pieceId).toBe('G01');
    expect(fit!.maxGapMm).toBeLessThan(1);
    expect(fit!.maxAngleDeg).toBeLessThanOrEqual(0.5);
    // Drehung: durchgehendes Gleis waagrecht, also um den halben Kreuzungswinkel gedreht.
    expect(Math.abs(fit!.rotationDeg - dkw!.angleDeg! / 2)).toBeLessThan(0.2);
    const ports = new Map(
      content.pieces
        .flatMap((piece) => piecePorts(piece, system))
        .map((port) => [`${port.ref.pieceId}:${port.ref.portId}`, port]),
    );
    const dkwConnections = content.connections.filter(
      (connection) => connection.a.pieceId === 'G01' || connection.b.pieceId === 'G01',
    );
    expect(dkwConnections).toHaveLength(4);
    for (const { a, b } of dkwConnections) {
      const pa = ports.get(`${a.pieceId}:${a.portId}`)!;
      const pb = ports.get(`${b.pieceId}:${b.portId}`)!;
      expect(distance(pa, pb)).toBeLessThan(1);
      expect(oppositionError(pa.headingDeg, pb.headingDeg)).toBeLessThanOrEqual(0.5);
    }
  });

  it('Prüfgruppe Gleisgeometrie.glp (Datensätze 28–32): unabhängig unter 1 mm und 0,5°', () => {
    const group = referenceData.groups.find(
      (entry) => entry.articleNumber === '24624',
    ) as GlpReferenceGroup;
    expect(group.central.index).toBe(28);
    expect(group.references.map((record) => record.index)).toEqual([29, 30, 31, 32]);
    const result = verifyAgainstGroup(dkw!, group, system, referenceData.scaleMmPerUnit);
    expect(result.maxGapMm).toBeLessThan(1);
    expect(result.maxAngleDeg).toBeLessThanOrEqual(0.5);
    expect(Math.abs(result.pose.rotationDeg - dkw!.angleDeg! / 2)).toBeLessThan(0.2);
    // Jeder Anschluss an einem anderen Referenzgleis.
    expect(new Set(result.assignment.map((entry) => entry.referenceIndex)).size).toBe(4);
  });

  it('erkennt eine falsche Geometrie (Gegenprobe: Anschluss D um 5 mm verschoben)', () => {
    const group = referenceData.groups.find(
      (entry) => entry.articleNumber === '24624',
    ) as GlpReferenceGroup;
    const broken = {
      ...dkw!,
      connections: dkw!.connections.map((port) =>
        port.id === 'D' ? { ...port, x: port.x + 5 } : port,
      ),
    };
    const result = verifyAgainstGroup(broken, group, system, referenceData.scaleMmPerUnit);
    expect(result.maxGapMm).toBeGreaterThan(1);
  });
});

// Testanlage: DKW mit vier Stumpfgleisen (je 2 × 24188 + Prellbock), jedes ein Standort mit
// Zufahrt an der DKW. Fiktiv, keine Annahme über die reale Anlage.
function dkwLayout(): { content: LayoutContent; dkwId: string } {
  let content = emptyContent('DKW-Prüfstand', { width: 1400, height: 700 });
  const placed = addPiece(content, system, '24624', { pose: { x: 560, y: 330, rotationDeg: 0 } });
  content = placed.content;
  for (const portId of ['A', 'B', 'C', 'D']) {
    const ids: string[] = [];
    let attach = { pieceId: placed.pieceId, portId };
    for (let i = 0; i < 2; i++) {
      const added = addPiece(content, system, '24188', { attachTo: attach });
      content = added.content;
      ids.push(added.pieceId);
      attach = { pieceId: added.pieceId, portId: 'B' };
    }
    const buffer = addPiece(content, system, '24977', { attachTo: attach });
    content = buffer.content;
    ids.push(buffer.pieceId);
    content = addLocation(content, `Gleis ${portId}`, ids, `L${portId}`).content;
    content = updateLocation(content, `L${portId}`, {
      accessPort: { pieceId: ids[0]!, portId: 'A' },
      allowLocomotives: true,
      allowWagons: true,
    });
  }
  return { content, dkwId: placed.pieceId };
}

describe('DKW 24624 – Anlage, Netz und Solver', () => {
  // Erst beim Testlauf aufbauen: der Editor setzt nur freigegebene Artikel ein.
  let content: LayoutContent;
  let dkwId: string;
  let network: ReturnType<typeof buildNetwork>;
  let model: ReturnType<typeof createModel>;
  const vehicles = [vehicle('L', 'locomotive', 110), vehicle('W1', 'wagon', 100)];
  beforeAll(() => {
    ({ content, dkwId } = dkwLayout());
    network = buildNetwork(content, system);
    model = createModel(network, vehicles);
  });
  const segmentOf = (locationId: string) => network.locations.get(locationId)!;

  it('eine Anlage mit DKW ist fehlerfrei und freigebbar', () => {
    const result = validateLayout(content, system);
    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.canRelease).toBe(true);
    const topology = buildTopology(content, system);
    expect(topology.switches.find((entry) => entry.pieceId === dkwId)?.states.sort()).toEqual([
      'curve',
      'straight',
    ]);
    expect(topology.edges.filter((edge) => edge.pieceId === dkwId)).toHaveLength(4);
  });

  it('Netz: von jedem Gleis genau die zwei bestätigten Ziele, beide Richtungen', () => {
    const expected: Record<string, Record<string, string>> = {
      A: { D: 'straight', C: 'curve' },
      B: { C: 'straight', D: 'curve' },
      C: { B: 'straight', A: 'curve' },
      D: { A: 'straight', B: 'curve' },
    };
    for (const [from, targets] of Object.entries(expected)) {
      const start = segmentOf(`L${from}`);
      const routes = network.routes.get(`${start.segmentId}:${start.accessEnd}`) ?? [];
      const reached = Object.fromEntries(
        routes.map((route) => {
          const target = [...network.locations].find(
            ([, entry]) => entry.segmentId === route.toSegment,
          )?.[0];
          const step = route.steps.find((entry) => entry.pieceId === dkwId);
          return [target?.slice(1) ?? '?', step?.requiredState ?? null];
        }),
      );
      expect(reached).toEqual(targets);
    }
  });

  const placementsIn = (locationId: string): Placement[] => [
    // Wagen vorn an der Zufahrt, Lok dahinter: die Lok schiebt den Wagen über die DKW.
    { vehicleId: 'W1', locationId, slotId: '', offsetMm: 0 },
    { vehicleId: 'L', locationId, slotId: '', offsetMm: 100 },
  ];

  for (const [from, to] of allRoutes.flatMap(([a, b]) => [
    [a, b],
    [b, a],
  ])) {
    const state = confirmed.straight.some(([a, b]) => pairKey(a, b) === pairKey(from!, to!))
      ? 'straight'
      : 'curve';
    it(`Solver: Wagen von Gleis ${from} nach ${to} in einer Fahrt (${state === 'straight' ? 'Kreuzungs' : 'Abzweig'}stellung)`, () => {
      const start = stateFromPlacements(model, placementsIn(`L${from}`));
      const goal: Goal = {
        conditions: [{ kind: 'contains', locationId: `L${to}`, wagonIds: ['W1'] }],
      };
      const result = solve(model, start, goal, ['L']);
      expect(result.status).toBe('SOLVED');
      if (result.status !== 'SOLVED') return;
      expect(result.moves).toHaveLength(1);
      expect(result.moves[0]!.steps).toEqual([
        { pieceId: dkwId, fromPort: from, toPort: to, requiredState: state },
      ]);
      expect(replay(content, system, model, start, result.moves, goal).ok).toBe(true);
    });
  }

  for (const [from, to] of [
    ['A', 'B'],
    ['C', 'D'],
  ] as const) {
    it(`Solver: Gleis ${from} → ${to} (gleiche Seite) nur mit Umsetzen über die Gegenseite`, () => {
      const start = stateFromPlacements(model, placementsIn(`L${from}`));
      const goal: Goal = {
        conditions: [{ kind: 'contains', locationId: `L${to}`, wagonIds: ['W1'] }],
      };
      const result = solve(model, start, goal, ['L']);
      expect(result.status).toBe('SOLVED');
      if (result.status !== 'SOLVED') return;
      expect(result.optimal).toBe(true);
      expect(result.moves).toHaveLength(2);
      for (const move of result.moves) {
        for (const step of move.steps.filter((entry) => entry.pieceId === dkwId)) {
          expect(allRoutes.map(([a, b]) => pairKey(a, b))).toContain(
            pairKey(step.fromPort, step.toPort),
          );
        }
      }
      expect(replay(content, system, model, start, result.moves, goal).ok).toBe(true);
    });
  }

  it('Replay lehnt einen nicht vorhandenen Fahrweg (A → B) ab', () => {
    const start = stateFromPlacements(model, placementsIn('LA'));
    const goal: Goal = { conditions: [{ kind: 'contains', locationId: 'LB', wagonIds: ['W1'] }] };
    const a = segmentOf('LA');
    const b = segmentOf('LB');
    const forged = [
      {
        locoId: 'L',
        fromSegment: a.segmentId,
        exitEnd: a.accessEnd,
        pulled: 0,
        toSegment: b.segmentId,
        entryEnd: b.accessEnd,
        via: [],
        steps: [{ pieceId: dkwId, fromPort: 'A', toPort: 'B', requiredState: 'straight' }],
      },
    ];
    expect(replay(content, system, model, start, forged, goal).ok).toBe(false);
  });
});
