// Aktueller Zustand einer Anlage (Änderung „Aufstellen“): Eine Anlage gibt es nur einmal, also hat
// sie genau einen bekannten Zustand. Er wird abgeglichen und ist Teil der Datensicherung.
// ID = ID der Anlage. Ein neuer Betriebstag beginnt immer mit diesem Zustand; jede bestätigte
// Zustandsänderung eines Betriebstags (Aufstellung, Abschluss, Zwischenstand, Korrektur,
// Ereignis) wird hier übernommen. Von Hand gespeichert wird nur nach Bestätigung.
import type { EntityMeta } from '../entity';
import type { Placement } from '../session/session';
import type { SetupOptions } from './positions';

export const layoutStateSchemaVersion = 1;

export interface LayoutState extends EntityMeta {
  layoutId: string;
  placements: Placement[];
  /** Zuletzt verwendete Einstellungen des Aufstellungsbildschirms. */
  options: SetupOptions;
  /** Herkunft des Zustands: Betriebstag (ID) oder von Hand gespeichert (null). */
  sessionId: string | null;
}
