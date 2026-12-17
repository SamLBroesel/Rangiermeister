// Nachrichtenformat zum Szenario-Worker (nur strukturiert klonbare Daten).
import type { ScenarioDefinition } from '../domain/session/scenarioDefinition';
import type { SessionVehicle } from '../domain/session/session';
import type { LayoutContent } from '../domain/track/layout';
import type { CompileResult, TravelMatrix } from '../generator/scenarioCompile';

interface Base {
  content: LayoutContent;
  trackSystemId: string;
  fleet: SessionVehicle[];
}

export interface CompileRequest extends Base {
  kind: 'compile';
  definition: ScenarioDefinition;
}

export interface TravelRequest extends Base {
  kind: 'travel';
}

export type ScenarioWorkerRequest = CompileRequest | TravelRequest;

export type ScenarioWorkerResponse =
  { kind: 'compile'; result: CompileResult } | { kind: 'travel'; result: TravelMatrix | null };
