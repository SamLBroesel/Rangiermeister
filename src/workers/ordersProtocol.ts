// Nachrichtenformat zwischen Oberfläche und Auftrags-Worker (nur strukturiert klonbare Daten).
import type { Placement, SessionLocomotive, SessionVehicle } from '../domain/session/session';
import type { Difficulty } from '../domain/shunting/order';
import type { LayoutContent } from '../domain/track/layout';

export interface OrderRequest {
  content: LayoutContent;
  trackSystemId: string;
  vehicles: SessionVehicle[];
  locomotives: SessionLocomotive[];
  placements: Placement[];
  stateRevision: number;
  seed: number;
  count: number;
  difficulties: Difficulty[];
}
