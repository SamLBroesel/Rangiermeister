import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildTrackPlanPreview,
  rotationFromSourceAngle,
  toSvgPath,
  transformPoint,
  type CatalogItem,
  type ImportedLayout,
} from '../src/trackplan/geometry';

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;

const layoutPath = '../../data/example-layouts/timesaver/layout-glp-import.json';
const layout = readJson<ImportedLayout>(layoutPath);
const catalog = readJson<{ items: CatalogItem[] }>(
  '../../data/track-systems/maerklin-c/catalog.json',
);

describe('Geometrie-Grundlagen', () => {
  it('dreht im Uhrzeigersinn bei y nach unten', () => {
    const point = transformPoint({ x: 10, y: 0 }, { x: 100, y: 100 }, 90);
    expect(point.x).toBeCloseTo(100);
    expect(point.y).toBeCloseTo(110);
  });

  it('kehrt den GLP-Winkel um', () => {
    expect(rotationFromSourceAngle(24)).toBe(-24);
  });

  it('erzeugt SVG-Pfade', () => {
    expect(
      toSvgPath([
        { x: 0, y: 0 },
        { x: 1.25, y: 2 },
      ]),
    ).toBe('M0.0 0.0 L1.3 2.0');
  });
});

describe('Vorläufige Timesaver-Darstellung', () => {
  const preview = buildTrackPlanPreview(layout, catalog.items);

  it('enthält alle 54 Gleiselemente und alle Verbindungen', () => {
    expect(preview.summary.pieceCount).toBe(54);
    expect(preview.summary.connectionCount).toBe(layout.connections.length);
    expect(preview.summary.openEndCount).toBe(8);
  });

  it('kennt jede verwendete Artikelnummer im Katalog', () => {
    const known = new Set(catalog.items.map((item) => item.articleNumber));
    for (const piece of layout.pieces) expect(known.has(piece.articleNumber)).toBe(true);
  });

  it('zeigt nur die DKW ohne Nenngeometrie (als Hypothese)', () => {
    const withoutGeometry = preview.pieces.filter((piece) => piece.displayStatus !== 'nominal');
    expect(withoutGeometry.map((piece) => piece.articleNumber)).toEqual(['24624']);
    expect(withoutGeometry[0]?.displayStatus).toBe('hypothesis');
  });

  it('meldet Abweichungen, statt sie zu korrigieren', () => {
    const { matchingConnections, deviatingConnections, unknownConnections, connectionCount } =
      preview.summary;
    expect(matchingConnections + deviatingConnections + unknownConnections).toBe(connectionCount);
    // Stand der Analyse in Phase 0: Die Mehrheit der Anschlüsse passt mit der empirischen Konvention.
    expect(matchingConnections).toBeGreaterThan(connectionCount / 2);
    expect(deviatingConnections).toBeGreaterThan(0);
  });

  it('verändert die Importdaten nicht', () => {
    const fresh = readJson<ImportedLayout>(layoutPath);
    buildTrackPlanPreview(fresh, catalog.items);
    expect(fresh).toEqual(readJson<ImportedLayout>(layoutPath));
  });

  it('stimmt mit der Stückliste pieces.csv überein', () => {
    const csv = readFileSync(
      new URL('../../data/example-layouts/timesaver/pieces.csv', import.meta.url),
      'utf8',
    );
    const rows = csv
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split(','));
    expect(rows).toHaveLength(54);
    for (const [id, article] of rows) {
      expect(layout.pieces.find((piece) => piece.id === id)?.articleNumber).toBe(article);
    }
  });
});
