// Lokale Datenbank (IndexedDB über Dexie). Nutzerdaten liegen ausschließlich hier, nie im
// Cache Storage. Schema-Versionen werden nur angehängt, veröffentlichte Versionen nie geändert.
import { Dexie, type DexieOptions, type EntityTable, type Transaction } from 'dexie';
import type { OwnTemplate, Vehicle } from '../domain/fleet/vehicle';
import type { HistoryEntry, Session } from '../domain/session/session';
import type { Layout } from '../domain/track/layout';
import type { StoredAsset } from './assets';

export type RangiermeisterDatabase = Dexie & {
  layouts: EntityTable<Layout, 'id'>;
  vehicles: EntityTable<Vehicle, 'id'>;
  templates: EntityTable<OwnTemplate, 'id'>;
  assets: EntityTable<StoredAsset, 'id'>;
  sessions: EntityTable<Session, 'id'>;
  history: EntityTable<HistoryEntry, 'id'>;
};

export const defaultDatabaseName = 'rangiermeister';

export interface SchemaVersion {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void>;
}

/**
 * v1 (Phase 1): Anlagen, Fuhrpark, eigene Vorlagen, Bilder.
 * v2 (Phase 2): Betriebstage (sessions) und ihre Historie.
 * Die übrigen Stores aus docs/Datenmodell.md (orders, scenarios, settings, syncMeta) folgen mit den
 * jeweiligen Phasen als neue Versionen.
 */
export const schemaVersions: readonly SchemaVersion[] = [
  {
    version: 1,
    stores: {
      layouts: 'id, updatedAt',
      vehicles: 'id, kind, templateId, updatedAt',
      templates: 'id, kind, updatedAt',
      assets: 'id',
    },
  },
  {
    version: 2,
    stores: {
      sessions: 'id, status, updatedAt',
      history: 'id, sessionId, [sessionId+sequence]',
    },
  },
];

export function openDatabase(
  name: string = defaultDatabaseName,
  options?: DexieOptions,
  versions: readonly SchemaVersion[] = schemaVersions,
): RangiermeisterDatabase {
  const db = new Dexie(name, options) as RangiermeisterDatabase;
  for (const { version, stores, upgrade } of versions) {
    const declared = db.version(version).stores(stores);
    if (upgrade) declared.upgrade(upgrade);
  }
  return db;
}
