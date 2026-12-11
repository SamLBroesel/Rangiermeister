// Typen des Abgleichs (docs/Architektur.md „Sync-Protokoll“).

/** Letzter gemeinsamer Stand je Entität (Basis für den Drei-Wege-Vergleich). */
export interface SyncMetaRecord {
  /** `${table}/${id}` */
  key: string;
  baseHash: string;
}

/** Konkurrierende Änderung derselben Entität auf zwei Geräten; wartet auf Entscheidung. */
export interface SyncConflict {
  key: string;
  table: string;
  id: string;
  label: string;
  localHash: string | null;
  remoteHash: string;
  remoteRow: Record<string, unknown> & { id: string };
  localDeleted: boolean;
  remoteDeleted: boolean;
  detectedAt: string;
}

export interface ManifestEntry {
  hash: string;
  revision: number | null;
  updatedAt: string | null;
  deleted: boolean;
}

export interface SyncManifest {
  format: 'rangiermeister-sync';
  version: 1;
  updatedAt: string;
  deviceId: string;
  entries: Record<string, ManifestEntry>;
  assets: string[];
}
