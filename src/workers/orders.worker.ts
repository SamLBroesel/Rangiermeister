// Web Worker für Auftragsgenerator und Varianten: Die Suche blockiert die Oberfläche nicht und
// lässt sich durch Beenden des Workers jederzeit abbrechen (docs/Machbarkeitspruefung.md „Suche“).
import { generateOrders, type OrderProgress, type OrderResult } from '../generator/orders';
import { reevaluateOffer, type ReevaluateResult } from '../generator/reevaluate';
import { traitVariants, type VariantResult } from '../generator/variants';
import { findTrackSystem } from '../library/trackSystems';
import type { OrderRequest } from './ordersProtocol';

export type OrderWorkerMessage =
  | { type: 'progress'; progress: OrderProgress }
  | { type: 'done'; result: OrderResult }
  | { type: 'variants'; result: VariantResult }
  | { type: 'reevaluated'; result: ReevaluateResult };

const scope = self as unknown as {
  postMessage: (message: OrderWorkerMessage) => void;
  onmessage: ((event: MessageEvent<OrderRequest>) => void) | null;
};

scope.onmessage = (event) => {
  const request = event.data;
  const system = findTrackSystem(request.trackSystemId);
  if (!system) {
    const message = `Gleissystem „${request.trackSystemId}“ fehlt.`;
    const result = { status: 'invalid' as const, message };
    scope.postMessage(
      request.kind === 'offers'
        ? { type: 'done', result }
        : request.kind === 'variants'
          ? { type: 'variants', result }
          : { type: 'reevaluated', result },
    );
    return;
  }
  const { trackSystemId: _ignored, ...rest } = request;
  void _ignored;
  if (request.kind === 'reevaluate') {
    scope.postMessage({ type: 'reevaluated', result: reevaluateOffer({ ...request, system }) });
    return;
  }
  if (request.kind === 'variants') {
    scope.postMessage({ type: 'variants', result: traitVariants({ ...request, system }) });
    return;
  }
  let lastPost = 0;
  const result = generateOrders({
    ...rest,
    system,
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
