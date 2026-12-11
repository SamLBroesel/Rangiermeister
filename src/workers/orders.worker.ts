// Web Worker für den Auftragsgenerator: Die Suche blockiert die Oberfläche nicht und lässt sich
// durch Beenden des Workers jederzeit abbrechen (docs/Machbarkeitspruefung.md „Suche“).
import { generateOrders, type OrderProgress, type OrderResult } from '../generator/orders';
import { findTrackSystem } from '../library/trackSystems';
import type { OrderRequest } from './ordersProtocol';

export type OrderWorkerMessage =
  { type: 'progress'; progress: OrderProgress } | { type: 'done'; result: OrderResult };

const scope = self as unknown as {
  postMessage: (message: OrderWorkerMessage) => void;
  onmessage: ((event: MessageEvent<OrderRequest>) => void) | null;
};

scope.onmessage = (event) => {
  const request = event.data;
  const system = findTrackSystem(request.trackSystemId);
  if (!system) {
    scope.postMessage({
      type: 'done',
      result: { status: 'invalid', message: `Gleissystem „${request.trackSystemId}“ fehlt.` },
    });
    return;
  }
  let lastPost = 0;
  const result = generateOrders({
    content: request.content,
    system,
    vehicles: request.vehicles,
    locomotives: request.locomotives,
    placements: request.placements,
    stateRevision: request.stateRevision,
    seed: request.seed,
    count: request.count,
    difficulties: request.difficulties,
    onProgress: (progress) => {
      const time = performance.now();
      if (time - lastPost < 100) return;
      lastPost = time;
      scope.postMessage({ type: 'progress', progress });
    },
  });
  scope.postMessage({ type: 'done', result });
};
