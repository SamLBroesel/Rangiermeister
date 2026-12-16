// Nachrichtenformat zwischen Oberfläche und Auftrags-Worker (nur strukturiert klonbare Daten).
import type { EventOrderRules } from '../domain/session/events';
import type { Placement, SessionLocomotive, SessionVehicle } from '../domain/session/session';
import type { Difficulty, OrderDerivation, OrderOffer } from '../domain/shunting/order';
import type { TraitOption } from '../domain/traits/traitRules';
import type { LayoutContent } from '../domain/track/layout';

export interface OrderContextRequest {
  content: LayoutContent;
  trackSystemId: string;
  vehicles: SessionVehicle[];
  locomotives: SessionLocomotive[];
  placements: Placement[];
  stateRevision: number;
  completedLocoIds: string[];
  eventRules?: EventOrderRules;
  seed: number;
}

export interface OffersRequest extends OrderContextRequest {
  kind: 'offers';
  count: number;
  difficulties: Difficulty[];
  /** Gelungene Planung: nur mit dieser Lok lösbare Angebote, ohne die verworfenen. */
  requireLocoId?: string;
  excludeSignatures?: string[];
}

export interface VariantsRequest extends OrderContextRequest {
  kind: 'variants';
  offer: OrderOffer;
  locoId: string;
  traitId: string;
  option: TraitOption;
  slot?: number;
}

export interface ReevaluateWorkerRequest extends OrderContextRequest {
  kind: 'reevaluate';
  offer: OrderOffer;
  id: string;
  derivedFrom?: OrderDerivation;
}

export type OrderRequest = OffersRequest | VariantsRequest | ReevaluateWorkerRequest;
