// Startet Auftragsgenerator bzw. Variantensuche im Web Worker, meldet Fortschritt und bricht bei
// Bedarf ab.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OrderProgress, OrderResult } from '../../generator/orders';
import type { VariantResult } from '../../generator/variants';
import type { OrderWorkerMessage } from '../../workers/orders.worker';
import type { ReevaluateResult } from '../../generator/reevaluate';
import type {
  OffersRequest,
  ReevaluateWorkerRequest,
  VariantsRequest,
} from '../../workers/ordersProtocol';

export type GenerationState =
  | { status: 'idle' }
  | { status: 'running'; progress: OrderProgress | null }
  | { status: 'done'; result: OrderResult; requestKey: string }
  | { status: 'failed'; message: string };

function useWorker() {
  const worker = useRef<Worker | null>(null);
  const stop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
  }, []);
  const create = useCallback(() => {
    stop();
    const instance = new Worker(new URL('../../workers/orders.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.current = instance;
    return instance;
  }, [stop]);
  useEffect(() => stop, [stop]);
  return { create, stop };
}

export function useOrderGeneration() {
  const [state, setState] = useState<GenerationState>({ status: 'idle' });
  const { create, stop } = useWorker();

  const start = useCallback(
    (request: OffersRequest, requestKey: string) => {
      const instance = create();
      setState({ status: 'running', progress: null });
      instance.onmessage = (event: MessageEvent<OrderWorkerMessage>) => {
        const message = event.data;
        if (message.type === 'progress') {
          setState({ status: 'running', progress: message.progress });
        } else if (message.type === 'done') {
          setState({ status: 'done', result: message.result, requestKey });
          stop();
        }
      };
      instance.onerror = (event) => {
        setState({ status: 'failed', message: event.message || 'Der Generator ist abgebrochen.' });
        stop();
      };
      instance.postMessage(request);
    },
    [create, stop],
  );

  const cancel = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  return { state, start, cancel };
}

export type VariantState =
  | { status: 'idle' }
  | { status: 'running'; option: string }
  | { status: 'done'; option: string; result: VariantResult }
  | { status: 'failed'; message: string };

export function useVariantSearch() {
  const [state, setState] = useState<VariantState>({ status: 'idle' });
  const { create, stop } = useWorker();

  const search = useCallback(
    (request: VariantsRequest) => {
      const instance = create();
      setState({ status: 'running', option: request.option });
      instance.onmessage = (event: MessageEvent<OrderWorkerMessage>) => {
        if (event.data.type !== 'variants') return;
        setState({ status: 'done', option: request.option, result: event.data.result });
        stop();
      };
      instance.onerror = (event) => {
        setState({ status: 'failed', message: event.message || 'Die Suche ist abgebrochen.' });
        stop();
      };
      instance.postMessage(request);
    },
    [create, stop],
  );

  const reset = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  return { state, search, reset };
}

export type ReevaluateState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; result: ReevaluateResult; requestId: string }
  | { status: 'failed'; message: string };

export function useReevaluation() {
  const [state, setState] = useState<ReevaluateState>({ status: 'idle' });
  const { create, stop } = useWorker();

  const run = useCallback(
    (request: ReevaluateWorkerRequest) => {
      const instance = create();
      setState({ status: 'running' });
      instance.onmessage = (event: MessageEvent<OrderWorkerMessage>) => {
        if (event.data.type !== 'reevaluated') return;
        setState({ status: 'done', result: event.data.result, requestId: request.id });
        stop();
      };
      instance.onerror = (event) => {
        setState({ status: 'failed', message: event.message || 'Die Berechnung ist abgebrochen.' });
        stop();
      };
      instance.postMessage(request);
    },
    [create, stop],
  );

  const reset = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  return { state, run, reset };
}
