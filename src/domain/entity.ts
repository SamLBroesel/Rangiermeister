// Gemeinsame Felder aller gespeicherten Entitäten (docs/Datenmodell.md): UUID, Schemaversion,
// Änderungszeit, Revision und Tombstone für den späteren Abgleich (Phase 7).

export interface EntityMeta {
  id: string;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  /** Steigt bei jeder gespeicherten Änderung um 1. */
  revision: number;
  /** Tombstone: gelöschte Entitäten bleiben für den Abgleich erhalten. */
  deleted: boolean;
}

export type Clock = () => string;

export const systemClock: Clock = () => new Date().toISOString();

export function createId(): string {
  return crypto.randomUUID();
}

export function newMeta(
  schemaVersion: number,
  clock: Clock = systemClock,
  id = createId(),
): EntityMeta {
  const now = clock();
  return { id, schemaVersion, createdAt: now, updatedAt: now, revision: 1, deleted: false };
}

/** Nächste Revision einer geänderten Entität. */
export function touch<T extends EntityMeta>(entity: T, clock: Clock = systemClock): T {
  return { ...entity, updatedAt: clock(), revision: entity.revision + 1 };
}

export function tombstone<T extends EntityMeta>(entity: T, clock: Clock = systemClock): T {
  return { ...touch(entity, clock), deleted: true };
}
