import { eventOrderRules } from '../../domain/session/events';
import type { OrderRecord } from '../../domain/session/orderRecord';
import type { Session } from '../../domain/session/session';
import type { OrderContextRequest } from '../../workers/ordersProtocol';

/** Lok je abgeschlossenem Auftrag in zeitlicher Reihenfolge. */
export function completedLocoIds(orders: readonly OrderRecord[]): string[] {
  return orders
    .filter((order) => order.status === 'completed' && order.locoId)
    .map((order) => order.locoId ?? '');
}

/** Vorgaben der beim aktuellen Stand geltenden Ereignisse. */
export function sessionEventRules(session: Session, orders: readonly OrderRecord[]) {
  const completed = orders.filter((order) => order.status === 'completed').length;
  return eventOrderRules(session, session.events ?? [], completed);
}

/** Gemeinsame Eingabe für Generator und Varianten aus dem eingefrorenen Betriebstag. */
export function contextRequest(
  session: Session,
  orders: readonly OrderRecord[],
  seed: number,
): OrderContextRequest {
  return {
    content: session.layout,
    trackSystemId: session.trackSystemId,
    vehicles: session.vehicles,
    locomotives: session.setup.locomotives,
    placements: session.placements,
    stateRevision: session.stateRevision,
    completedLocoIds: completedLocoIds(orders),
    eventRules: sessionEventRules(session, orders),
    seed,
  };
}

export function vehicleLabel(session: Session, id: string): string {
  const vehicle = session.vehicles.find((entry) => entry.id === id);
  return vehicle ? vehicle.name : id;
}
