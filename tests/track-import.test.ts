import { describe, expect, it } from 'vitest';
import timesaverRaw from '../data/example-layouts/timesaver/layout-glp-import.json';
import { importGlpLayout } from '../src/domain/track/glpImport';
import { buildTopology } from '../src/domain/track/topology';
import { validateLayout } from '../src/domain/track/validation';
import { exampleLayouts } from '../src/library/exampleLayouts';
import { requireTrackSystem } from '../src/library/trackSystems';

const system = requireTrackSystem('maerklin-c');

describe('GLP-Import Timesaver', () => {
  const original = JSON.stringify(timesaverRaw);
  const { content, report } = importGlpLayout(timesaverRaw, system);

  it('übernimmt alle 54 Gleiselemente und genau die vorhandenen Verbindungen', () => {
    expect(content.pieces).toHaveLength(54);
    expect(content.connections).toHaveLength(timesaverRaw.connections.length);
    expect(report.openEnds).toHaveLength(8);
  });

  it('lässt die Originaldaten unverändert', () => {
    expect(JSON.stringify(timesaverRaw)).toBe(original);
  });

  it('alle unabhängig prüfbaren Verbindungen passen auf unter 1 mm und 0,5°', () => {
    expect(report.checkedConnections).toBe(50);
    expect(report.deviations).toEqual([]);
    expect(report.maxGapMm).toBeLessThan(1);
    expect(report.maxAngleDeg).toBeLessThanOrEqual(0.5);
  });

  it('setzt die vier in GLP umgekehrt nummerierten Prellböcke gedreht ein', () => {
    expect(report.reversedBufferIds).toEqual(['G32', 'G50', 'G51', 'G52']);
    for (const end of report.openEnds) expect(end.portId).toBe('END');
  });

  it('leitet die DKW nur als Hypothese ab und sperrt damit die Freigabe', () => {
    expect(report.hypothesisPieceIds).toEqual(['G01']);
    const dkw = content.pieces.find((piece) => piece.id === 'G01');
    expect(dkw?.derivedPorts?.ports).toHaveLength(4);
    const result = validateLayout(content, system);
    expect(result.canRelease).toBe(false);
    expect(
      result.issues
        .filter((entry) => entry.code === 'unverifiedGeometry')
        .map((entry) => entry.pieceIds),
    ).toEqual([['G01']]);
  });

  it('meldet außer der DKW keine Topologiefehler; Prellböcke schließen alle Enden ab', () => {
    const result = validateLayout(content, system);
    const errors = result.issues.filter((entry) => entry.severity === 'error');
    expect(errors.map((entry) => entry.code)).toEqual(['unverifiedGeometry']);
    expect(result.issues.some((entry) => entry.code === 'outsideBoard')).toBe(false);
    expect(result.issues.some((entry) => entry.code === 'disconnected')).toBe(false);
  });

  it('bildet einen zusammenhängenden Graphen mit acht Prellbock-Enden und sechs Weichen', () => {
    const topology = buildTopology(content, system);
    expect(topology.components).toHaveLength(1);
    expect(topology.nodes.filter((node) => node.kind === 'bufferEnd')).toHaveLength(8);
    expect(topology.nodes.filter((node) => node.kind === 'open')).toHaveLength(0);
    expect(topology.switches).toHaveLength(6);
  });

  it('liefert die Beispielanlage aus den Originaldaten', () => {
    const [example] = exampleLayouts();
    expect(example?.content.pieces).toHaveLength(54);
    expect(example?.report.deviations).toEqual([]);
  });
});
