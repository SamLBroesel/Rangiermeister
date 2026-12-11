// Mitgelieferte Beispielanlagen. Sie sind schreibgeschützt und werden bei jedem Start aus den
// unveränderten Originaldaten erzeugt; Bearbeiten geht nur über eine eigene Kopie.
import timesaverImport from '../../data/example-layouts/timesaver/layout-glp-import.json';
import { importGlpLayout, type GlpImportReport } from '../domain/track/glpImport';
import type { LayoutContent } from '../domain/track/layout';
import { requireTrackSystem } from './trackSystems';

export interface ExampleLayout {
  /** Stabile ID der Beispielanlage (nicht Teil der Datenbank). */
  id: string;
  trackSystemId: string;
  description: string;
  source: string;
  content: LayoutContent;
  report: GlpImportReport;
}

function timesaver(): ExampleLayout {
  const system = requireTrackSystem('maerklin-c');
  const { content, report } = importGlpLayout(timesaverImport, system);
  return {
    id: 'example-timesaver',
    trackSystemId: system.id,
    description:
      'Rangierpuzzle nach René Helbig, 54 Gleiselemente, aus einem GLP-Projekt übernommen. Standorte, Kapazitäten und Lokstellplätze sind noch nicht festgelegt.',
    source: 'data/example-layouts/timesaver/layout-glp-import.json',
    content,
    report,
  };
}

let cache: readonly ExampleLayout[] | null = null;

export function exampleLayouts(): readonly ExampleLayout[] {
  cache ??= [timesaver()];
  return cache;
}

export function findExampleLayout(id: string): ExampleLayout | undefined {
  return exampleLayouts().find((example) => example.id === id);
}
