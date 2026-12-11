// Startet den Auftragsgenerator im Web Worker, meldet Fortschritt und bricht bei Bedarf ab.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OrderProgress, OrderResult } from '../../generator/orders';
import type { OrderWorkerMessage } from '../../workers/orders.worker';
import type { OrderRequest } from '../../workers/ordersProtocol';

export type GenerationState =
  | { status: 'idle' }
  | { status: 'running'; progress: OrderProgress | null }
  | { status: 'done'; result: OrderResult; requestKey: string }
  | { status: 'failed'; message: string };

export function useOrderGeneration() {
  const [state, setState] = useState<GenerationState>({ status: 'idle' });
  const worker = useRef<Worker | null>(null);

  const stop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
  }, []);

  const start = useCallback(
    (request: OrderRequest, requestKey: string) => {
      stop();
      const instance = new Worker(new URL('../../workers/orders.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.current = instance;
      setState({ status: 'running', progress: null });
      instance.onmessage = (event: MessageEvent<OrderWorkerMessage>) => {
        const message = event.data;
        if (message.type === 'progress') {
          setState({ status: 'running', progress: message.progress });
        } else {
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
    [stop],
  );

  const cancel = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { state, start, cancel };
}
