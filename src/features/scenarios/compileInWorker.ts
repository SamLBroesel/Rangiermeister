// Szenarioprüfung und Fahrtentabelle im Web Worker als Promise; ein Abbruchsignal beendet den
// Worker sofort.
import type { CompileResult, TravelMatrix } from '../../generator/scenarioCompile';
import type {
  CompileRequest,
  ScenarioWorkerRequest,
  ScenarioWorkerResponse,
  TravelRequest,
} from '../../workers/scenarioProtocol';

function run(
  request: ScenarioWorkerRequest,
  signal?: AbortSignal,
): Promise<ScenarioWorkerResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../../workers/scenario.worker.ts', import.meta.url), {
      type: 'module',
    });
    const finish = () => {
      worker.terminate();
      signal?.removeEventListener('abort', abort);
    };
    function abort() {
      finish();
      reject(new DOMException('Abgebrochen.', 'AbortError'));
    }
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener('abort', abort);
    worker.onmessage = (event: MessageEvent<ScenarioWorkerResponse>) => {
      finish();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || 'Die Szenarioprüfung ist abgebrochen.'));
    };
    worker.postMessage(request);
  });
}

export async function compileInWorker(
  request: Omit<CompileRequest, 'kind'>,
  signal?: AbortSignal,
): Promise<CompileResult> {
  const response = await run({ ...request, kind: 'compile' }, signal);
  if (response.kind !== 'compile') throw new Error('Unerwartete Antwort des Szenario-Workers.');
  return response.result;
}

export async function travelInWorker(
  request: Omit<TravelRequest, 'kind'>,
  signal?: AbortSignal,
): Promise<TravelMatrix | null> {
  const response = await run({ ...request, kind: 'travel' }, signal);
  if (response.kind !== 'travel') throw new Error('Unerwartete Antwort des Szenario-Workers.');
  return response.result;
}
