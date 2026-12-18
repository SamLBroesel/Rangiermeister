import { eventOrderRules } from '../../domain/session/events';
import type { OrderRecord } from '../../domain/session/orderRecord';
import type { Session } from '../../domain/session/session';
import { traitRule, usageLimits } from '../../domain/traits/traitRules';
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

/** Stempel auf einer Lokkarte (Ereignisse, Einsatzgrenzen). */
export interface LocoStamp {
  /** Ereignis, wegen dessen die Eigenschaft ruht. */
  suspendedBy?: string;
  /** Grund, aus dem die Lok aussetzt. */
  outOfService?: string;
  /** Text des Stempels bei Sperre. */
  outOfServiceLabel?: string;
  /** Einsetzbare Eigenschaft ist verbraucht. */
  traitUsed?: boolean;
}

/**
 * Ist die einsetzbare Eigenschaft verbraucht? Einmal pro Betriebstag: in irgendeinem Auftrag
 * eingesetzt. Einmal pro Auftrag: im übergebenen (laufenden) Auftrag eingesetzt.
 */
export function traitUsedUp(
  traitId: string,
  orders: readonly OrderRecord[],
  current?: OrderRecord,
): boolean {
  const rule = traitRule(traitId);
  if (!traitId || !rule?.option) return false;
  const used = (order: OrderRecord) => order.traitUses.some((use) => use.traitId === traitId);
  return rule.optionScope === 'session' ? orders.some(used) : !!current && used(current);
}

/**
 * Stempel je Lok beim aktuellen Stand: ruhende Eigenschaft (Frisch gewartet), Sperre durch ein
 * Ereignis (Lokschaden, Überhitzung, Lokvorgaben) und Einsatzgrenzen (Rangierpause, Begrenzter
 * Kraftstoff), solange sie gelten. Gleich auf der Betriebstags- und der Auftragsseite.
 */
export function locoStamps(
  session: Session,
  orders: readonly OrderRecord[],
): Map<string, LocoStamp> {
  const rules = sessionEventRules(session, orders);
  const suspended = new Set(rules.suspendedTraitLocoIds);
  const outOfService = new Map(rules.excludedLocos.map((entry) => [entry.locoId, entry.reason]));
  const limits = usageLimits(session.setup.locomotives, completedLocoIds(orders));
  const stamps = new Map<string, LocoStamp>();
  for (const entry of session.setup.locomotives) {
    const stamp: LocoStamp = {};
    if (suspended.has(entry.vehicleId)) stamp.suspendedBy = 'Frisch gewartet';
    if (traitUsedUp(entry.traitId, orders)) stamp.traitUsed = true;
    const reason = outOfService.get(entry.vehicleId);
    const limit = limits.get(entry.vehicleId);
    if (reason !== undefined) stamp.outOfService = reason;
    else if (limit && !limit.lifted) {
      stamp.outOfService = limit.reason;
      stamp.outOfServiceLabel = entry.traitId === 'trait-16' ? 'Rangierpause' : 'Tank leer';
    }
    if (Object.keys(stamp).length > 0) stamps.set(entry.vehicleId, stamp);
  }
  return stamps;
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
