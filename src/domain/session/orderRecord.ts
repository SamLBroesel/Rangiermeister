// Gewählter Auftrag eines Betriebstags (docs/Datenmodell.md „Order“). Mit der Wahl werden die
// übrigen Angebote verworfen. Varianten aus positiven Lokeigenschaften ersetzen die Instanz; die
// ursprüngliche bleibt zur Nachvollziehbarkeit erhalten.
import type { EntityMeta } from '../entity';
import type { OrderOffer } from '../shunting/order';
import type { TraitOption } from '../traits/traitRules';

export const orderSchemaVersion = 1;

export type OrderStatus = 'selected' | 'discarded' | 'completed' | 'aborted';

export interface TraitUse {
  traitId: string;
  option: TraitOption;
  locoId: string;
  fromOfferId: string;
  at: string;
}

export interface OrderRecord extends EntityMeta {
  sessionId: string;
  /** Laufende Nummer im Betriebstag (Anzeige „Auftrag 003“). */
  number: number;
  status: OrderStatus;
  /** Aktuell gültige Instanz (ggf. Variante). */
  offer: OrderOffer;
  originalOffer: OrderOffer;
  locoId: string | null;
  traitUses: TraitUse[];
  /** Angezeigte Schritte der Musterlösung (optional, 0 = verborgen). */
  revealedSteps: number;
  selectedAt: string;
  closedAt: string | null;
}

export function orderNumberLabel(number: number): string {
  return `Auftrag ${String(number).padStart(3, '0')}`;
}
