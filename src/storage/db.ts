// Lokale Datenbank (IndexedDB über Dexie). Nutzerdaten liegen ausschließlich hier, nie im
// Cache Storage. Schema-Versionen werden nur angehängt, veröffentlichte Versionen nie geändert.
import { Dexie, type DexieOptions, type EntityTable, type Transaction } from 'dexie';
import type { OwnTemplate, Vehicle } from '../domain/fleet/vehicle';
import type { OrderRecord } from '../domain/session/orderRecord';
import type { Campaign, Scenario } from '../domain/session/scenario';
import type { LayoutState } from '../domain/setup/layoutState';
import type { SyncConflict, SyncMetaRecord } from '../sync/syncTypes';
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
  orders: EntityTable<OrderRecord, 'id'>;
  scenarios: EntityTable<Scenario, 'id'>;
  campaigns: EntityTable<Campaign, 'id'>;
  syncMeta: EntityTable<SyncMetaRecord, 'key'>;
  syncConflicts: EntityTable<SyncConflict, 'key'>;
  layoutStates: EntityTable<LayoutState, 'id'>;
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
 * v3 (Phase 4): gewählte Aufträge (orders).
 * v4 (Phase 6): Szenarien und Kampagnen.
 * v5 (Phase 7): Abgleichstand (syncMeta) und offene Abgleichkonflikte. Einstellungen liegen
 * weiterhin im localStorage (nur Darstellung), nicht in der Datenbank.
 * v6: aktueller Zustand je Anlage (layoutStates, ID = Anlagen-ID), abgeglichen und gesichert.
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
  {
    version: 3,
    stores: {
      orders: 'id, sessionId, status, [sessionId+number]',
    },
  },
  {
    version: 4,
    stores: {
      scenarios: 'id, updatedAt',
      campaigns: 'id, updatedAt',
    },
  },
  {
    version: 5,
    stores: {
      syncMeta: 'key',
      syncConflicts: 'key',
    },
  },
  {
    version: 6,
    stores: {
      layoutStates: 'id, updatedAt',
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
