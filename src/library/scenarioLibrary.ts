// Mitgelieferte Szenarien (data/scenarios/*.json). Jede Vorlage enthält die Szenariobeschreibung
// und eine Kopie von Anlage und Fahrzeugen, für die sie geschrieben wurde. Beim Vorbereiten werden
// die aktuelle Anlage (gleiche ID) und die aktuellen Fahrzeuge bevorzugt, damit Änderungen an der
// realen Anlage gelten; fehlen sie, gilt die Kopie. Geprüft wird in jedem Fall vor dem Speichern.
import { z } from 'zod';
import {
  scenarioDefinitionSchema,
  type ScenarioDefinition,
} from '../domain/session/scenarioDefinition';
import type { SessionVehicle } from '../domain/session/session';
import type { LayoutContent } from '../domain/track/layout';

const builtInSchema = z.object({
  builtInId: z.string().regex(/^[a-z0-9-]+$/),
  version: z.number().int().min(1),
  layoutId: z.string(),
  layoutName: z.string(),
  trackSystemId: z.string(),
  layout: z.looseObject({ name: z.string(), locations: z.array(z.unknown()) }),
  vehicles: z.array(z.looseObject({ id: z.string(), kind: z.enum(['locomotive', 'wagon']) })),
  definition: scenarioDefinitionSchema,
});

export interface BuiltInScenario {
  builtInId: string;
  version: number;
  layoutId: string;
  layoutName: string;
  trackSystemId: string;
  layout: LayoutContent;
  vehicles: SessionVehicle[];
  definition: ScenarioDefinition;
}

const files = import.meta.glob('../../data/scenarios/*.json', { eager: true, import: 'default' });

let cache: readonly BuiltInScenario[] | null = null;

export function builtInScenarios(): readonly BuiltInScenario[] {
  cache ??= Object.keys(files)
    .sort()
    .map((path) => {
      const parsed = builtInSchema.parse(files[path]);
      // Anlage und Fahrzeuge stammen aus einer Sicherung der App und haben deren Form.
      return parsed as unknown as BuiltInScenario;
    });
  return cache;
}
