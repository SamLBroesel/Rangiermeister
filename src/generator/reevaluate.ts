// Einen bestehenden Auftrag mit unverändertem Ziel aus dem aktuellen Zustand neu lösen: nach einem
// erfassten Zwischenstand (Musterlösung neu) oder für „Plan B“ (erledigten Auftrag erneut wählen).
// Es gelten dieselben Regeln wie im Generator: je Lok gelöst, unabhängig nachgespielt.
import type { OrderDerivation, OrderOffer } from '../domain/shunting/order';
import { createContext, evaluateCandidate, type OrderContextInput } from './orders';

export interface ReevaluateRequest extends OrderContextInput {
  offer: OrderOffer;
  id: string;
  seed: number;
  derivedFrom?: OrderDerivation;
}

export type ReevaluateResult =
  | { status: 'solved'; offer: OrderOffer }
  | { status: 'satisfied' }
  | { status: 'none'; message: string }
  | { status: 'invalid'; message: string };

export function reevaluateOffer(request: ReevaluateRequest): ReevaluateResult {
  const created = createContext(request);
  if (created.status !== 'ok') return created;
  const { offer } = request;
  const evaluation = evaluateCandidate(
    created.context,
    {
      params: offer.params,
      goal: offer.goal,
      wagonIds: offer.wagonIds,
      sourceLocationIds: offer.sourceLocationIds,
      targetLocationIds: offer.targetLocationIds,
    },
    {
      id: request.id,
      seed: request.seed,
      ...(request.derivedFrom ? { derivedFrom: request.derivedFrom } : {}),
    },
  );
  switch (evaluation.status) {
    case 'solved':
      return { status: 'solved', offer: { ...evaluation.offer, text: offer.text } };
    case 'satisfied':
      return { status: 'satisfied' };
    case 'unknown':
      return {
        status: 'none',
        message:
          'Im Zeitbudget wurde keine geprüfte Lösung gefunden; der Auftrag wird nicht angeboten.',
      };
    case 'unsolvable':
      return {
        status: 'none',
        message: 'Aus dem aktuellen Zustand ist der Auftrag mit keiner geeigneten Lok lösbar.',
      };
  }
}
