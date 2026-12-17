// Abgleich über einen Dateispeicher (Dropbox-App-Ordner), docs/Architektur.md „Sync-Protokoll“:
//
// - Remote: `/sync/manifest.json` (Entitäten mit Hash, Revision, Tombstone; Bild-IDs),
//   `/sync/objects/<hash>.json` (Inhalte nach Hash), `/sync/assets/<sha256>.json` (Bilder).
// - Drei-Wege-Vergleich je Entität: lokal (L), Dropbox (R), letzter gemeinsamer Stand (B).
//   L = R: gleich. Nur eine Seite geändert: übernehmen bzw. hochladen. Beide geändert: Konflikt.
// - Konflikt an einem Betriebstag: Die lokale Partie bleibt, die Dropbox-Partie wird mit ihren
//   neuen Aufträgen und Einträgen als beendete Konfliktkopie erhalten. Zwei Rangierzustände werden
//   nie gemischt. Szenario-Konflikte werden zusammengeführt (neuerer Stand, Läufe beider Seiten).
//   Sonstige Konflikte (auch Löschung gegen Änderung) entscheidet der Spieler.
// - Inhalte und Bilder werden vor dem Manifest hochgeladen; das Manifest ist der Commit und wird
//   nur bedingt auf die gelesene Revision geschrieben. Bei einem Konflikt wird neu gelesen.
// - Heruntergeladene Inhalte werden geprüft und in einer Transaktion übernommen. Was sich lokal
//   inzwischen geändert hat, wird nicht überschrieben (nächster Abgleich).
import { createId } from '../domain/entity';
import { mergeScenarios, type Scenario } from '../domain/session/scenario';
import {
  assetFromBackup,
  assetToBackup,
  backupTables,
  rowSchema,
  type BackupAsset,
  type BackupTable,
} from '../storage/backup';
import type { StoredAsset } from '../storage/assets';
import type { RangiermeisterDatabase } from '../storage/db';
import type { DropboxMetadata, WriteMode } from './dropbox/api';
import { DropboxError } from './dropbox/api';
import { canonicalJson, hashText } from './canonical';
import type { ManifestEntry, SyncConflict, SyncManifest } from './syncTypes';

export const manifestPath = '/sync/manifest.json';
const objectPath = (hash: string) => `/sync/objects/${hash}.json`;
const assetPath = (id: string) => `/sync/assets/${id}.json`;

export interface RemoteStore {
  download(path: string): Promise<{ content: string; metadata: DropboxMetadata | null }>;
  upload(path: string, content: string, mode: WriteMode): Promise<DropboxMetadata>;
}

type Row = Record<string, unknown> & { id: string };

export interface SyncResult {
  pushed: number;
  pulled: number;
  conflicts: number;
  conflictCopies: number;
  /** Automatisch zusammengeführte Szenarien (Läufe beider Geräte). */
  merged: number;
}

export class SyncConflictRetryError extends Error {}

const keyOf = (table: string, id: string) => `${table}/${id}`;

function splitKey(key: string): { table: BackupTable; id: string } | null {
  const slash = key.indexOf('/');
  const table = key.slice(0, slash) as BackupTable;
  if (slash < 0 || !backupTables.includes(table)) return null;
  return { table, id: key.slice(slash + 1) };
}

function isNotFound(error: unknown) {
  return error instanceof DropboxError && error.kind === 'not-found';
}

function isConflict(error: unknown) {
  return error instanceof DropboxError && error.kind === 'conflict';
}

function emptyManifest(deviceId: string, now: string): SyncManifest {
  return {
    format: 'rangiermeister-sync',
    version: 1,
    updatedAt: now,
    deviceId,
    entries: {},
    assets: [],
  };
}

async function readManifest(
  remote: RemoteStore,
  deviceId: string,
  now: string,
): Promise<{ manifest: SyncManifest; rev: string | null }> {
  try {
    const { content, metadata } = await remote.download(manifestPath);
    const manifest = JSON.parse(content) as SyncManifest;
    if (manifest.format !== 'rangiermeister-sync' || typeof manifest.entries !== 'object') {
      throw new Error('Das Abgleichsmanifest in Dropbox ist ungültig.');
    }
    if (manifest.version > 1) {
      throw new Error(
        'Die Daten in Dropbox stammen aus einer neueren App-Version. Bitte aktualisieren.',
      );
    }
    return { manifest: { ...manifest, assets: manifest.assets ?? [] }, rev: metadata?.rev ?? null };
  } catch (error) {
    if (isNotFound(error)) return { manifest: emptyManifest(deviceId, now), rev: null };
    throw error;
  }
}

function label(table: BackupTable, row: Row | null): string {
  const name = row?.name ?? row?.layoutName ?? row?.summary ?? row?.id;
  const kinds: Record<BackupTable, string> = {
    layouts: 'Anlage',
    templates: 'Vorlage',
    vehicles: 'Fahrzeug',
    sessions: 'Betriebstag',
    history: 'Historieneintrag',
    orders: 'Auftrag',
    scenarios: 'Szenario',
    campaigns: 'Kampagne',
    layoutStates: 'Anlagenzustand',
  };
  return `${kinds[table]} „${String(name)}“`;
}

function entryOf(row: Row, hash: string): ManifestEntry {
  return {
    hash,
    revision: typeof row.revision === 'number' ? row.revision : null,
    updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : null,
    deleted: row.deleted === true,
  };
}

async function localSnapshot(db: RangiermeisterDatabase) {
  const local = new Map<string, { row: Row; hash: string; text: string }>();
  for (const table of backupTables) {
    for (const row of (await db.table(table).toArray()) as Row[]) {
      const text = canonicalJson(row);
      local.set(keyOf(table, row.id), { row, hash: await hashText(text), text });
    }
  }
  return local;
}

async function fetchRow(remote: RemoteStore, key: string, hash: string): Promise<Row> {
  const parts = splitKey(key);
  if (!parts) throw new Error(`Unbekannter Eintrag ${key} im Manifest.`);
  const { content } = await remote.download(objectPath(hash));
  if ((await hashText(content)) !== hash)
    throw new Error(`Inhalt ${key} ist beschädigt (Prüfsumme).`);
  const row = rowSchema(parts.table).parse(JSON.parse(content)) as Row;
  if (row.id !== parts.id) throw new Error(`Inhalt ${key} passt nicht zum Manifest.`);
  return row;
}

async function uploadIfMissing(remote: RemoteStore, path: string, content: string) {
  try {
    await remote.upload(path, content, { '.tag': 'add' });
  } catch (error) {
    // Inhaltsadressiert: existiert die Datei schon, ist sie identisch.
    if (!isConflict(error)) throw error;
  }
}

/** Ein Abgleich; wiederholt bis zu dreimal, wenn ein anderes Gerät gleichzeitig committet. */
export async function synchronize(
  db: RangiermeisterDatabase,
  remote: RemoteStore,
  deviceId: string,
  now: () => string = () => new Date().toISOString(),
): Promise<SyncResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await syncOnce(db, remote, deviceId, now);
      // Konfliktkopien und zusammengeführte Szenarien entstehen lokal und werden gleich mit
      // hochgeladen.
      if (result.conflictCopies > 0 || result.merged > 0) {
        const follow = await syncOnce(db, remote, deviceId, now);
        return {
          ...follow,
          conflictCopies: result.conflictCopies,
          merged: result.merged + follow.merged,
          pulled: result.pulled + follow.pulled,
        };
      }
      return result;
    } catch (error) {
      if (error instanceof SyncConflictRetryError && attempt < 2) continue;
      if (error instanceof SyncConflictRetryError) {
        throw new Error(
          'Ein anderes Gerät gleicht gerade ab. Bitte gleich noch einmal versuchen.',
          {
            cause: error,
          },
        );
      }
      throw error;
    }
  }
  throw new Error('Abgleich nicht möglich.');
}

async function syncOnce(
  db: RangiermeisterDatabase,
  remote: RemoteStore,
  deviceId: string,
  now: () => string,
): Promise<SyncResult> {
  const { manifest, rev } = await readManifest(remote, deviceId, now());
  const local = await localSnapshot(db);
  const bases = new Map((await db.syncMeta.toArray()).map((m) => [m.key, m.baseHash]));
  const nextEntries: Record<string, ManifestEntry> = { ...manifest.entries };
  const pushes = new Map<string, string>(); // hash -> Inhalt
  // expectedLocal: kanonischer Text des lokalen Stands bei der Planung (undefined = nicht vorhanden).
  const pulls = new Map<string, { hash: string; expectedLocal: string | undefined }>();
  const newBases = new Map<string, string>();
  const conflicts: string[] = [];

  const keys = new Set([...local.keys(), ...Object.keys(manifest.entries)]);
  for (const key of keys) {
    const parts = splitKey(key);
    if (!parts) continue;
    const L = local.get(key);
    const R = manifest.entries[key]?.hash;
    const B = bases.get(key);
    if (L?.hash === R) {
      if (R) newBases.set(key, R);
      continue;
    }
    if (!L) {
      // Lokal nicht vorhanden: neu in Dropbox übernehmen; bewusst lokal entfernt (B = R) bleibt so.
      if (R && R !== B) pulls.set(key, { hash: R, expectedLocal: undefined });
      continue;
    }
    if (!R || R === B) {
      pushes.set(L.hash, L.text);
      nextEntries[key] = entryOf(L.row, L.hash);
      newBases.set(key, L.hash);
      continue;
    }
    if (L.hash === B) {
      pulls.set(key, { hash: R, expectedLocal: L.text });
      continue;
    }
    conflicts.push(key);
  }

  // Inhalte aus Dropbox vorab laden und prüfen (vor jeder Änderung).
  const pulled = new Map<string, Row>();
  for (const [key, { hash }] of pulls) pulled.set(key, await fetchRow(remote, key, hash));
  const conflictRows = new Map<string, Row>();
  for (const key of conflicts) {
    const hash = manifest.entries[key]?.hash;
    if (hash) conflictRows.set(key, await fetchRow(remote, key, hash));
  }

  // Szenario-Konflikte (beide Seiten vorhanden): zusammenführen statt nachfragen.
  const scenarioMerges = new Map<string, { row: Row; expectedLocal: string }>();
  for (const key of conflicts) {
    if (!key.startsWith('scenarios/')) continue;
    const L = local.get(key);
    const R = conflictRows.get(key);
    if (!L || !R || L.row.deleted === true || R.deleted === true) continue;
    const row = mergeScenarios(L.row as unknown as Scenario, R as unknown as Scenario);
    scenarioMerges.set(key, { row: row as unknown as Row, expectedLocal: L.text });
  }

  // Betriebstag-Konflikte: Dropbox-Partie samt ihrer neuen Aufträge/Einträge als Kopie erhalten.
  const sessionConflicts = conflicts.filter((key) => key.startsWith('sessions/'));
  const copies = new Map<string, string>();
  for (const key of sessionConflicts) {
    const id = splitKey(key)?.id;
    if (id) copies.set(id, createId());
  }
  const rehomed: {
    table: BackupTable;
    row: Row;
    originalKey: string;
    tombstone: Row;
    hash: string;
  }[] = [];
  for (const [key, row] of pulled) {
    const parts = splitKey(key);
    const copyId = copies.get(String(row.sessionId));
    if (
      parts &&
      copyId &&
      pulls.get(key)?.expectedLocal === undefined &&
      (parts.table === 'orders' || parts.table === 'history')
    ) {
      // Kopie unter der Konfliktkopie; das Original wird als Tombstone zurückgegeben, damit es
      // auf dem anderen Gerät nicht in der weitergeführten Partie bleibt.
      const tombstone: Row = {
        ...row,
        deleted: true,
        ...(typeof row.revision === 'number' ? { revision: row.revision + 1 } : {}),
      };
      const text = canonicalJson(tombstone);
      const hash = await hashText(text);
      rehomed.push({
        table: parts.table,
        row: { ...row, id: createId(), sessionId: copyId },
        originalKey: key,
        tombstone,
        hash,
      });
      pushes.set(hash, text);
      nextEntries[key] = entryOf(tombstone, hash);
      pulled.delete(key);
    }
  }

  // Bilder: fehlende hochladen, neue herunterladen und prüfen.
  const remoteAssets = new Set(manifest.assets);
  const localAssets = await db.assets.toArray();
  for (const asset of localAssets) {
    if (!remoteAssets.has(asset.id)) {
      await uploadIfMissing(
        remote,
        assetPath(asset.id),
        JSON.stringify(await assetToBackup(asset)),
      );
      remoteAssets.add(asset.id);
    }
  }
  const localAssetIds = new Set(localAssets.map((a) => a.id));
  const newAssets: StoredAsset[] = [];
  for (const id of manifest.assets) {
    if (localAssetIds.has(id)) continue;
    const { content } = await remote.download(assetPath(id));
    newAssets.push(await assetFromBackup(JSON.parse(content) as BackupAsset));
  }

  // Commit: Inhalte zuerst, dann das Manifest bedingt auf die gelesene Revision.
  const sessionPushes = sessionConflicts.length; // lokale Partie wird nach der Kopie hochgeladen
  const manifestChanged =
    pushes.size > 0 || remoteAssets.size !== manifest.assets.length || sessionPushes > 0;
  for (const key of sessionConflicts) {
    const L = local.get(key);
    if (!L) continue;
    pushes.set(L.hash, L.text);
    nextEntries[key] = entryOf(L.row, L.hash);
    newBases.set(key, L.hash);
  }
  for (const [hash, text] of pushes) await uploadIfMissing(remote, objectPath(hash), text);
  if (manifestChanged) {
    const next: SyncManifest = {
      ...manifest,
      updatedAt: now(),
      deviceId,
      entries: nextEntries,
      assets: [...remoteAssets].sort(),
    };
    try {
      await remote.upload(
        manifestPath,
        JSON.stringify(next),
        rev ? { '.tag': 'update', update: rev } : { '.tag': 'add' },
      );
    } catch (error) {
      if (isConflict(error)) throw new SyncConflictRetryError();
      throw error;
    }
  }

  // Lokal übernehmen (eine Transaktion).
  const detectedAt = now();
  let applied = 0;
  await db.transaction(
    'rw',
    [...backupTables.map((t) => db.table(t)), db.assets, db.syncMeta, db.syncConflicts],
    async () => {
      for (const [key, row] of pulled) {
        const parts = splitKey(key);
        if (!parts) continue;
        const current = (await db.table(parts.table).get(parts.id)) as Row | undefined;
        // Kein crypto.subtle in der Transaktion (würde sie vorzeitig beenden): Textvergleich.
        const currentText = current ? canonicalJson(current) : undefined;
        if (currentText !== pulls.get(key)?.expectedLocal) continue; // inzwischen lokal geändert
        await db.table(parts.table).put(row);
        const hash = pulls.get(key)?.hash;
        if (hash) newBases.set(key, hash);
        applied++;
      }
      for (const [sessionId, copyId] of copies) {
        const row = conflictRows.get(keyOf('sessions', sessionId));
        if (!row) continue;
        await db.table('sessions').put({
          ...row,
          id: copyId,
          status: row.status === 'active' ? 'ended' : row.status,
          endedAt: row.endedAt ?? detectedAt,
          layoutName: `${String(row.layoutName ?? '')} (Konfliktkopie)`,
        });
        const hash = manifest.entries[keyOf('sessions', sessionId)]?.hash;
        if (hash)
          newBases.set(
            keyOf('sessions', sessionId),
            local.get(keyOf('sessions', sessionId))?.hash ?? hash,
          );
      }
      for (const entry of rehomed) {
        await db.table(entry.table).put(entry.row);
        await db.table(entry.table).put(entry.tombstone);
        newBases.set(entry.originalKey, entry.hash);
      }
      for (const asset of newAssets) {
        if (!(await db.assets.get(asset.id))) await db.assets.put(asset);
      }
      // Zusammengeführt: Basis = Dropbox-Stand, der nächste Durchgang lädt das Ergebnis hoch.
      for (const [key, merge] of scenarioMerges) {
        const parts = splitKey(key);
        const remoteHash = manifest.entries[key]?.hash;
        if (!parts || !remoteHash) continue;
        const current = (await db.table(parts.table).get(parts.id)) as Row | undefined;
        if (!current || canonicalJson(current) !== merge.expectedLocal) {
          scenarioMerges.delete(key);
          continue;
        }
        await db.table(parts.table).put(merge.row);
        newBases.set(key, remoteHash);
      }
      for (const [key, baseHash] of newBases) await db.syncMeta.put({ key, baseHash });
      // Offene Konflikte neu setzen.
      await db.syncConflicts.clear();
      for (const key of conflicts) {
        if (key.startsWith('sessions/') || scenarioMerges.has(key)) continue;
        const parts = splitKey(key);
        const remoteRow = conflictRows.get(key);
        const remoteHash = manifest.entries[key]?.hash;
        if (!parts || !remoteRow || !remoteHash) continue;
        const localRow = local.get(key)?.row ?? null;
        const conflict: SyncConflict = {
          key,
          table: parts.table,
          id: parts.id,
          label: label(parts.table, localRow ?? remoteRow),
          localHash: local.get(key)?.hash ?? null,
          remoteHash,
          remoteRow,
          localDeleted: localRow?.deleted === true,
          remoteDeleted: remoteRow.deleted === true,
          detectedAt,
        };
        await db.syncConflicts.put(conflict);
      }
    },
  );

  return {
    pushed: pushes.size,
    pulled: applied + rehomed.length,
    conflicts: conflicts.length - sessionConflicts.length - scenarioMerges.size,
    conflictCopies: copies.size,
    merged: scenarioMerges.size,
  };
}

/**
 * Konflikt entscheiden. „local“: lokale Version gilt und wird beim nächsten Abgleich hochgeladen.
 * „remote“: Dropbox-Version wird lokal übernommen.
 */
export async function resolveConflict(
  db: RangiermeisterDatabase,
  key: string,
  choice: 'local' | 'remote',
): Promise<void> {
  await db.transaction(
    'rw',
    [...backupTables.map((t) => db.table(t)), db.syncMeta, db.syncConflicts],
    async () => {
      const conflict = await db.syncConflicts.get(key);
      if (!conflict) return;
      const parts = splitKey(key);
      if (!parts) return;
      if (choice === 'remote') await db.table(parts.table).put(conflict.remoteRow);
      // Basis = Dropbox-Stand: lokal unverändert → übernehmen; lokal geändert → hochladen.
      await db.syncMeta.put({ key, baseHash: conflict.remoteHash });
      await db.syncConflicts.delete(key);
    },
  );
}
