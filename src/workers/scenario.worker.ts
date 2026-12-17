// Web Worker für die Szenarioprüfung und die Fahrtentabelle (generator/scenarioCompile.ts): Die
// Solver-Läufe blockieren die Oberfläche nicht.
import { compileScenario, travelMatrix } from '../generator/scenarioCompile';
import { findTrackSystem } from '../library/trackSystems';
import type { ScenarioWorkerRequest, ScenarioWorkerResponse } from './scenarioProtocol';

const scope = self as unknown as {
  postMessage: (message: ScenarioWorkerResponse) => void;
  onmessage: ((event: MessageEvent<ScenarioWorkerRequest>) => void) | null;
};

scope.onmessage = (event) => {
  const request = event.data;
  const system = findTrackSystem(request.trackSystemId);
  if (request.kind === 'travel') {
    scope.postMessage({
      kind: 'travel',
      result: system ? travelMatrix(request.content, system, request.fleet) : null,
    });
    return;
  }
  scope.postMessage({
    kind: 'compile',
    result: system
      ? compileScenario({ ...request, system })
      : { ok: false, problems: [`Gleissystem „${request.trackSystemId}“ fehlt.`] },
  });
};
