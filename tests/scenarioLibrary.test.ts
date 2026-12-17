// Alle mitgelieferten Szenarien (data/scenarios/*.json): Form, Geschichte, Eindeutigkeit und
// Lösbarkeit jedes Schritts mit dem Spielbudget (docs/Szenarien.md).
import { describe, expect, it } from 'vitest';
import { scenarioDefinitionSchema } from '../src/domain/session/scenarioDefinition';
import { defaultCandidateBudget } from '../src/generator/orders';
import { compileScenario } from '../src/generator/scenarioCompile';
import { builtInScenarios } from '../src/library/scenarioLibrary';
import { requireTrackSystem } from '../src/library/trackSystems';

const system = requireTrackSystem('maerklin-c');
const all = builtInScenarios();

describe('Mitgelieferte Szenarien', () => {
  it('eindeutige Kennungen und Titel, alle für dieselbe Anlage', () => {
    expect(all.length).toBeGreaterThanOrEqual(32);
    expect(new Set(all.map((entry) => entry.builtInId)).size).toBe(all.length);
    expect(new Set(all.map((entry) => entry.definition.title)).size).toBe(all.length);
    expect(new Set(all.map((entry) => entry.layoutId)).size).toBe(1);
  });

  it.each(all.map((entry) => [entry.builtInId, entry] as const))(
    '%s: gültig, mit Geschichte zu jedem Schritt',
    (_id, entry) => {
      expect(scenarioDefinitionSchema.parse(entry.definition)).toBeTruthy();
      expect(entry.definition.intro.length).toBeGreaterThan(40);
      expect(entry.definition.outro.length).toBeGreaterThan(10);
      expect(entry.definition.steps.every((step) => step.story.length > 20)).toBe(true);
      const known = new Set(entry.vehicles.map((vehicle) => vehicle.id));
      const placed = entry.definition.start.flatMap((placement) => placement.vehicleIds);
      expect(placed.every((id) => known.has(id))).toBe(true);
    },
  );

  // Schritt für Schritt mit dem Knotenbudget des Spiels (Zeit ohne Grenze, Tests laufen parallel).
  it.each(all.map((entry) => [entry.builtInId, entry] as const))(
    '%s: jeder Schritt mit dem Spielbudget lösbar, höchstens 90 Minuten',
    (_id, entry) => {
      const result = compileScenario({
        definition: entry.definition,
        content: entry.layout,
        system,
        fleet: entry.vehicles,
        budget: { ...defaultCandidateBudget, timeMs: 600_000 },
      });
      if (!result.ok) throw new Error(result.problems.join(' '));
      expect(result.scenario.durationMin).toBeLessThanOrEqual(90);
    },
    120_000,
  );
});
