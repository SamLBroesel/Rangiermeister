// Datensicherung: Export als JSON (inkl. Bilder, ohne Zugangsdaten), Import mit Prüfung, Vorschau
// und ausdrücklicher Bestätigung; Zusammenführen oder Ersetzen.
import { useState } from 'react';
import { notify, notifyError } from '../../app/toasts';
import {
  applyImport,
  backupFileName,
  exportBackup,
  parseBackup,
  previewImport,
  tableLabels,
  type BackupFile,
  type ImportMode,
  type ImportPreview,
} from '../../storage/backup';
import { repository } from '../../storage/instance';
import { Button, Dialog, Notice, Panel, Segmented } from '../../ui/components';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupPanel() {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ backup: BackupFile; preview: ImportPreview } | null>(
    null,
  );
  const [mode, setMode] = useState<ImportMode>('merge');
  const [confirming, setConfirming] = useState(false);

  const exportNow = async () => {
    setBusy(true);
    try {
      const backup = await exportBackup(repository.db, __APP_VERSION__);
      download(backupFileName(backup.exportedAt), JSON.stringify(backup));
      notify('Sicherung erstellt.');
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const backup = await parseBackup(file);
      setPending({ backup, preview: await previewImport(repository.db, backup) });
      setMode('merge');
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!pending) return;
    setBusy(true);
    setConfirming(false);
    try {
      const result = await applyImport(repository.db, pending.backup, mode);
      notify(
        `Import abgeschlossen: ${result.written} Einträge übernommen` +
          (result.conflictCopies ? `, ${result.conflictCopies} Konfliktkopie(n).` : '.'),
      );
      setPending(null);
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Datensicherung">
      <p className="small">
        Exportiert Anlagen, Fuhrpark, Fotos, Betriebstage, Aufträge, Historie, Szenarien und
        Kampagnen als JSON-Datei. Dropbox-Zugangsdaten sind nie enthalten.
      </p>
      <div className="button-row">
        <Button icon="export" disabled={busy} onClick={() => void exportNow()}>
          Sicherung exportieren
        </Button>
        <label className="btn btn--secondary btn--normal file-button">
          <span>Sicherung importieren …</span>
          <input
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            disabled={busy}
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </label>
      </div>
      {pending && (
        <div className="stack">
          <p className="small">
            Sicherung vom {new Date(pending.backup.exportedAt).toLocaleString('de-DE')} (Version{' '}
            {pending.backup.appVersion}) wurde geprüft. Vorschau:
          </p>
          <table className="history-table">
            <caption className="visually-hidden">Vorschau des Imports</caption>
            <thead>
              <tr>
                <th scope="col">Daten</th>
                <th scope="col">In der Datei</th>
                <th scope="col">Neu</th>
                <th scope="col">Aktueller</th>
                <th scope="col">Gleich</th>
                <th scope="col">Lokal neuer</th>
                <th scope="col">Konflikt</th>
              </tr>
            </thead>
            <tbody>
              {pending.preview.tables
                .filter((row) => row.incoming > 0)
                .map((row) => (
                  <tr key={row.table}>
                    <td>{tableLabels[row.table]}</td>
                    <td>{row.incoming}</td>
                    <td>{row.added}</td>
                    <td>{row.updated}</td>
                    <td>{row.unchanged}</td>
                    <td>{row.kept}</td>
                    <td>{row.conflicts}</td>
                  </tr>
                ))}
              <tr>
                <td>Fotos</td>
                <td>{pending.preview.assets.incoming}</td>
                <td>{pending.preview.assets.added}</td>
                <td colSpan={4} />
              </tr>
            </tbody>
          </table>
          {pending.preview.conflictSessions.length > 0 && (
            <Notice tone="warning">
              Betriebstage mit abweichendem Stand ({pending.preview.conflictSessions.join(', ')})
              werden beim Zusammenführen als beendete Konfliktkopie übernommen; deine lokalen
              Betriebstage bleiben unverändert.
            </Notice>
          )}
          <Segmented<ImportMode>
            label="Importart"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'merge', label: 'Zusammenführen' },
              { value: 'replace', label: 'Alles ersetzen' },
            ]}
          />
          <p className="small muted">
            {mode === 'merge'
              ? 'Neuere Stände aus der Datei werden übernommen, lokal neuere bleiben.'
              : 'Alle lokalen Nutzerdaten werden durch die Datei ersetzt.'}
          </p>
          <div className="button-row">
            <Button variant="ghost" disabled={busy} onClick={() => setPending(null)}>
              Abbrechen
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => setConfirming(true)}>
              Import übernehmen
            </Button>
          </div>
        </div>
      )}
      <Dialog
        open={confirming}
        title={mode === 'replace' ? 'Alle Daten ersetzen?' : 'Sicherung zusammenführen?'}
        onClose={() => setConfirming(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Abbrechen
            </Button>
            <Button
              variant={mode === 'replace' ? 'danger' : 'primary'}
              onClick={() => void apply()}
            >
              {mode === 'replace' ? 'Ersetzen' : 'Zusammenführen'}
            </Button>
          </>
        }
      >
        <p>
          {mode === 'replace'
            ? 'Alle lokalen Anlagen, Fahrzeuge, Betriebstage und Fotos werden gelöscht und durch die Sicherung ersetzt. Exportiere vorher eine eigene Sicherung, falls du sie noch brauchst.'
            : 'Die geprüfte Sicherung wird in einem Schritt übernommen.'}
        </p>
      </Dialog>
    </Panel>
  );
}
