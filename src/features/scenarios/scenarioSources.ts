// Grundlagen für mitgelieferte und generierte Szenarien: aktuelle Anlagen und einsatzbereite
// Fahrzeuge, Prüfung im Worker und Übernahme als Szenario.
import type { Vehicle } from '../../domain/fleet/vehicle';
import type { ScenarioDraft, ScenarioOrigin } from '../../domain/session/scenario';
import type { ScenarioDefinition } from '../../domain/session/scenarioDefinition';
import type { SessionVehicle } from '../../domain/session/session';
import { sessionVehicleOf } from '../../domain/session/snapshot';
import { contentOf, type Layout, type LayoutContent } from '../../domain/track/layout';
import type { CompiledScenario } from '../../generator/scenarioCompile';
import type { BuiltInScenario } from '../../library/scenarioLibrary';
import { repository, scenarioRepository } from '../../storage/instance';
import { compileInWorker } from './compileInWorker';

export function eligibleFleet(vehicles: readonly Vehicle[]): SessionVehicle[] {
  return vehicles
    .filter((vehicle) => !vehicle.deleted)
    .flatMap((vehicle) => {
      const entry = sessionVehicleOf(vehicle);
      return entry.eligible ? [entry.vehicle] : [];
    });
}

export function releasedLayouts(layouts: readonly Layout[]): Layout[] {
  return layouts.filter((layout) => !layout.deleted && layout.status === 'released');
}

export function draftFromCompiled(
  compiled: CompiledScenario,
  meta: {
    definition: ScenarioDefinition;
    layoutId: string;
    layoutName: string;
    trackSystemId: string;
    content: LayoutContent;
    origin: ScenarioOrigin;
    builtInId?: string;
    builtInVersion?: number;
  },
): ScenarioDraft {
  return {
    name: meta.definition.title,
    description: '',
    layoutId: meta.layoutId,
    layoutName: meta.layoutName,
    trackSystemId: meta.trackSystemId,
    layout: structuredClone(meta.content),
    vehicles: compiled.vehicles,
    traits: [],
    locomotives: compiled.locomotives,
    start: compiled.start,
    steps: compiled.steps,
    sourceSessionId: null,
    origin: meta.origin,
    ...(meta.builtInId ? { builtInId: meta.builtInId } : {}),
    ...(meta.builtInVersion ? { builtInVersion: meta.builtInVersion } : {}),
    intro: meta.definition.intro,
    outro: meta.definition.outro,
    difficulty: compiled.difficulty,
    durationMin: compiled.durationMin,
    runs: [],
  };
}

/**
 * Mitgeliefertes Szenario vorbereiten: aktuelle Anlage (gleiche ID, freigegeben) und aktuelle
 * Fahrzeuge bevorzugen, sonst die Kopie aus der Vorlage; dann prüfen und speichern.
 */
export async function prepareBuiltIn(builtIn: BuiltInScenario) {
  const [layouts, vehicles] = await Promise.all([
    repository.listLayouts(),
    repository.listVehicles(),
  ]);
  const live = releasedLayouts(layouts).find((layout) => layout.id === builtIn.layoutId);
  const content = live ? contentOf(live) : builtIn.layout;
  const current = new Map(
    vehicles.filter((v) => !v.deleted).map((vehicle) => [vehicle.id, vehicle]),
  );
  const fleet = builtIn.vehicles.flatMap((copy) => {
    const vehicle = current.get(copy.id);
    if (!vehicle) return [copy];
    const entry = sessionVehicleOf(vehicle);
    return entry.eligible ? [entry.vehicle] : [];
  });
  const result = await compileInWorker({
    definition: builtIn.definition,
    content,
    trackSystemId: builtIn.trackSystemId,
    fleet,
  });
  if (!result.ok) {
    const missing = builtIn.vehicles
      .filter((copy) => !fleet.some((vehicle) => vehicle.id === copy.id))
      .map((copy) => copy.name);
    throw new Error(
      `Das Szenario passt nicht zur aktuellen Anlage bzw. zum Fuhrpark: ${[
        ...(missing.length > 0 ? [`nicht einsatzbereit: ${missing.join(', ')}.`] : []),
        ...result.problems,
      ].join(' ')}`,
    );
  }
  return scenarioRepository.upsertBuiltIn({
    ...draftFromCompiled(result.scenario, {
      definition: builtIn.definition,
      layoutId: builtIn.layoutId,
      layoutName: live?.name ?? builtIn.layoutName,
      trackSystemId: builtIn.trackSystemId,
      content,
      origin: 'builtIn',
      builtInId: builtIn.builtInId,
      builtInVersion: builtIn.version,
    }),
    builtInId: builtIn.builtInId,
  });
}
