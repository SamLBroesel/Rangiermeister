// Export und Import (docs/Datenmodell.md, docs/Architektur.md „Sicherheit“): versioniertes JSON mit
// allen Nutzerdaten einschließlich Tombstones und eigener Bilder (Base64). Zugangsdaten (Dropbox-
// Tokens) liegen nicht in der Datenbank und sind nie Teil des Exports.
//
// Import: Größe begrenzen, JSON und Schema prüfen, Bilder nach Signatur und Hash prüfen, Vorschau
// zeigen, dann in einer Transaktion übernehmen. Zusammenführen nach Revision; gleiche Revision mit
// anderem Inhalt ist ein Konflikt: lokale Daten bleiben, ein Betriebstag aus der Datei wird als
// beendete Konfliktkopie mit neuer ID erhalten (nie zwei Rangierzustände blind mischen).
import { z } from 'zod';
import { createId } from '../domain/entity';
import { canonicalJson } from '../sync/canonical';
import { sha256Hex, validateImage, type StoredAsset } from './assets';
import { schemaVersions, type RangiermeisterDatabase } from './db';

export const backupFormat = 'rangiermeister-backup';
export const backupVersion = 1;
export const maxBackupBytes = 100 * 1024 * 1024;

/** Gesicherte Tabellen in Abhängigkeitsreihenfolge. */
export const backupTables = [
  'layouts',
  'templates',
  'vehicles',
  'sessions',
  'history',
  'orders',
  'scenarios',
  'campaigns',
  'layoutStates',
] as const;

export type BackupTable = (typeof backupTables)[number];

export const tableLabels: Record<BackupTable, string> = {
  layouts: 'Anlagen',
  templates: 'Eigene Vorlagen',
  vehicles: 'Fahrzeuge',
  sessions: 'Betriebstage',
  history: 'Historieneinträge',
  orders: 'Aufträge',
  scenarios: 'Szenarien',
  campaigns: 'Kampagnen',
  layoutStates: 'Anlagenzustände',
};

type Row = Record<string, unknown> & { id: string };

export interface BackupAsset {
  id: string;
  mimeType: string;
  size: number;
  createdAt: string;
  dataBase64: string;
}

export interface BackupFile {
  format: typeof backupFormat;
  version: number;
  exportedAt: string;
  appVersion: string;
  databaseVersion: number;
  data: Record<BackupTable, Row[]>;
  assets: BackupAsset[];
}

const currentDatabaseVersion = Math.max(...schemaVersions.map((v) => v.version));

const entitySchema = z
  .object({
    id: z.string().min(1).max(200),
    schemaVersion: z.number().int().min(1).max(1),
    revision: z.number().int().min(1),
    updatedAt: z.string(),
    deleted: z.boolean(),
  })
  .passthrough();

const historySchema = z
  .object({
    id: z.string().min(1).max(200),
    sessionId: z.string(),
    sequence: z.number().int(),
    action: z.string(),
    at: z.string(),
    summary: z.string(),
  })
  .passthrough();

/** Schema einer Zeile je Tabelle (Import und Abgleich). */
export function rowSchema(table: BackupTable) {
  return table === 'history' ? historySchema : entitySchema;
}

const assetSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{64}$/),
  mimeType: z.string(),
  size: z.number().int().min(0),
  createdAt: z.string(),
  dataBase64: z.string(),
});

const fileSchema = z.object({
  format: z.literal(backupFormat),
  version: z.number().int(),
  exportedAt: z.string(),
  appVersion: z.string(),
  databaseVersion: z.number().int(),
  data: z.object(
    Object.fromEntries(
      backupTables.map((table) => [
        table,
        z.array(table === 'history' ? historySchema : entitySchema).default([]),
      ]),
    ) as Record<BackupTable, z.ZodDefault<z.ZodArray<typeof entitySchema>>>,
  ),
  assets: z.array(assetSchema).default([]),
});

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function assetToBackup(asset: StoredAsset): Promise<BackupAsset> {
  return {
    id: asset.id,
    mimeType: asset.mimeType,
    size: asset.size,
    createdAt: asset.createdAt,
    dataBase64: toBase64(new Uint8Array(await asset.blob.arrayBuffer())),
  };
}

/** Prüft ein Bild aus einer Datei oder vom Abgleich: Signatur, Größe und Hash (= ID). */
export async function assetFromBackup(entry: BackupAsset): Promise<StoredAsset> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(entry.dataBase64);
  } catch {
    throw new BackupError(`Bild ${entry.id.slice(0, 8)} ist nicht lesbar.`);
  }
  const blob = new Blob([bytes], { type: entry.mimeType });
  const mimeType = await validateImage(blob);
  if ((await sha256Hex(blob)) !== entry.id) {
    throw new BackupError(`Bild ${entry.id.slice(0, 8)} ist beschädigt (Prüfsumme).`);
  }
  return { id: entry.id, blob, mimeType, size: blob.size, createdAt: entry.createdAt };
}

export async function exportBackup(
  db: RangiermeisterDatabase,
  appVersion: string,
  now: () => string = () => new Date().toISOString(),
): Promise<BackupFile> {
  return db.transaction('r', [...backupTables.map((t) => db.table(t)), db.assets], async () => {
    const data = {} as Record<BackupTable, Row[]>;
    for (const table of backupTables) data[table] = (await db.table(table).toArray()) as Row[];
    const assets = await Promise.all((await db.assets.toArray()).map(assetToBackup));
    return {
      format: backupFormat,
      version: backupVersion,
      exportedAt: now(),
      appVersion,
      databaseVersion: currentDatabaseVersion,
      data,
      assets,
    };
  });
}

export function backupFileName(exportedAt: string): string {
  return `rangiermeister-sicherung-${exportedAt.slice(0, 10)}.json`;
}

/** Datei lesen und prüfen (noch ohne Änderung der Datenbank). */
export async function parseBackup(file: Blob): Promise<BackupFile> {
  if (file.size > maxBackupBytes) {
    throw new BackupError(`Die Datei ist größer als ${maxBackupBytes / 1024 / 1024} MB.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new BackupError('Die Datei ist kein gültiges JSON.');
  }
  const parsed = fileSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new BackupError(
      `Keine gültige Rangiermeister-Sicherung${issue ? ` (${issue.path.join('.')}: ${issue.message})` : ''}.`,
    );
  }
  const backup = parsed.data as unknown as BackupFile;
  if (backup.version > backupVersion || backup.databaseVersion > currentDatabaseVersion) {
    throw new BackupError(
      'Die Sicherung stammt aus einer neueren App-Version. Bitte zuerst aktualisieren.',
    );
  }
  for (const asset of backup.assets) await assetFromBackup(asset);
  return backup;
}

export type ImportMode = 'merge' | 'replace';

export interface TablePreview {
  table: BackupTable;
  incoming: number;
  added: number;
  updated: number;
  unchanged: number;
  kept: number;
  conflicts: number;
}

export interface ImportPreview {
  tables: TablePreview[];
  assets: { incoming: number; added: number };
  conflictSessions: string[];
}

type Decision = 'add' | 'update' | 'unchanged' | 'keep' | 'conflict';

function decide(local: Row | undefined, incoming: Row, table: BackupTable): Decision {
  if (!local) return 'add';
  if (canonicalJson(local) === canonicalJson(incoming)) return 'unchanged';
  if (table === 'history') return 'keep';
  const lr = Number(local.revision ?? 0);
  const ir = Number(incoming.revision ?? 0);
  if (ir > lr) return 'update';
  if (ir < lr) return 'keep';
  return 'conflict';
}

export async function previewImport(
  db: RangiermeisterDatabase,
  backup: BackupFile,
): Promise<ImportPreview> {
  const tables: TablePreview[] = [];
  const conflictSessions: string[] = [];
  for (const table of backupTables) {
    const rows = backup.data[table];
    const preview: TablePreview = {
      table,
      incoming: rows.length,
      added: 0,
      updated: 0,
      unchanged: 0,
      kept: 0,
      conflicts: 0,
    };
    for (const row of rows) {
      const local = (await db.table(table).get(row.id)) as Row | undefined;
      const decision = decide(local, row, table);
      if (decision === 'add') preview.added++;
      else if (decision === 'update') preview.updated++;
      else if (decision === 'unchanged') preview.unchanged++;
      else if (decision === 'keep') preview.kept++;
      else {
        preview.conflicts++;
        if (table === 'sessions') conflictSessions.push(String(row.layoutName ?? row.id));
      }
    }
    tables.push(preview);
  }
  let added = 0;
  for (const asset of backup.assets) if (!(await db.assets.get(asset.id))) added++;
  return { tables, assets: { incoming: backup.assets.length, added }, conflictSessions };
}

export interface ImportResult {
  written: number;
  conflictCopies: number;
}

/**
 * Übernimmt eine geprüfte Sicherung in einer Transaktion. „replace“ ersetzt alle Nutzerdaten,
 * „merge“ führt nach Revision zusammen (siehe Dateikopf).
 */
export async function applyImport(
  db: RangiermeisterDatabase,
  backup: BackupFile,
  mode: ImportMode,
  now: () => string = () => new Date().toISOString(),
): Promise<ImportResult> {
  const assets = await Promise.all(backup.assets.map(assetFromBackup));
  return db.transaction('rw', [...backupTables.map((t) => db.table(t)), db.assets], async () => {
    let written = 0;
    let conflictCopies = 0;
    if (mode === 'replace') {
      for (const table of backupTables) await db.table(table).clear();
      await db.assets.clear();
    }
    const copiedSessions = new Map<string, string>();
    for (const table of backupTables) {
      for (const row of backup.data[table]) {
        const local = (await db.table(table).get(row.id)) as Row | undefined;
        const decision = mode === 'replace' ? 'add' : decide(local, row, table);
        if (decision === 'add' || decision === 'update') {
          await db.table(table).put(row);
          written++;
        } else if (decision === 'conflict' && table === 'sessions') {
          const copyId = createId();
          copiedSessions.set(row.id, copyId);
          await db.table('sessions').put({
            ...row,
            id: copyId,
            status: row.status === 'setup' ? 'setup' : 'ended',
            endedAt: row.endedAt ?? now(),
            layoutName: `${String(row.layoutName ?? '')} (Konfliktkopie)`,
            deleted: row.status === 'setup' ? true : row.deleted,
          });
          conflictCopies++;
        }
      }
      // Historie und Aufträge einer Konfliktkopie mitnehmen (neue IDs, gleiche Inhalte).
      if (table === 'sessions' || copiedSessions.size === 0) continue;
      if (table === 'history' || table === 'orders') {
        for (const row of backup.data[table]) {
          const copyId = copiedSessions.get(String(row.sessionId));
          if (!copyId) continue;
          const local = (await db.table(table).get(row.id)) as Row | undefined;
          if (local && canonicalJson(local) === canonicalJson(row)) continue;
          await db.table(table).put({ ...row, id: createId(), sessionId: copyId });
        }
      }
    }
    // Höchstens ein laufender Betriebstag: ein lokal laufender bleibt, sonst der zuletzt geänderte;
    // weitere laufende aus der Datei werden beendet (ihr Zustand bleibt in der Historie erhalten).
    const incomingIds = new Set(backup.data.sessions.map((s) => s.id));
    const active = ((await db.sessions.toArray()) as unknown as Row[])
      .filter((s) => s.status === 'active' && !s.deleted)
      .sort((a, b) => {
        const localA = incomingIds.has(a.id) ? 1 : 0;
        const localB = incomingIds.has(b.id) ? 1 : 0;
        return localA - localB || String(b.updatedAt).localeCompare(String(a.updatedAt));
      });
    for (const session of active.slice(1)) {
      await db.table('sessions').put({ ...session, status: 'ended', endedAt: now() });
    }
    for (const asset of assets) {
      if (!(await db.assets.get(asset.id))) await db.assets.put(asset);
    }
    return { written, conflictCopies };
  });
}
