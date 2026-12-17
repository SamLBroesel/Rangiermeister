// Abgleich mit Dropbox: Status, manueller Abgleich und offene Konflikte zur Entscheidung.
import { notify, notifyError } from '../../app/toasts';
import { repository, useLiveQuery } from '../../storage/instance';
import { useDropboxState } from '../../sync/dropbox/instance';
import { resolveConflict } from '../../sync/syncEngine';
import { syncNow, useSyncState } from '../../sync/syncService';
import { Badge, Button, Notice, Panel } from '../../ui/components';

function formatTime(iso: string | null): string {
  if (!iso) return 'noch nie';
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

export function SyncPanel() {
  const auth = useDropboxState();
  const sync = useSyncState();
  const conflicts = useLiveQuery(() => repository.db.syncConflicts.toArray(), 'sync-conflicts');
  if (auth.status !== 'connected') return null;
  const list = conflicts.status === 'ready' ? conflicts.value : [];
  const result = sync.lastResult;
  return (
    <Panel title="Abgleich">
      <p className="small">
        {sync.status === 'syncing' ? (
          <Badge kind="order">Gleicht ab …</Badge>
        ) : sync.status === 'error' ? (
          <Badge kind="negative">Fehler</Badge>
        ) : (
          <Badge kind="positive" icon="check">
            Bereit
          </Badge>
        )}{' '}
        Letzter Abgleich: {formatTime(sync.lastSyncAt)}
        {result &&
          ` · ${result.pushed} hochgeladen, ${result.pulled} übernommen` +
            (result.conflictCopies > 0 ? `, ${result.conflictCopies} Konfliktkopie(n)` : '') +
            (result.merged > 0 ? `, ${result.merged} Szenario(s) zusammengeführt` : '')}
      </p>
      {sync.message && <Notice tone="warning">{sync.message}</Notice>}
      <Button
        variant="primary"
        icon="cloud"
        disabled={sync.status === 'syncing'}
        onClick={() =>
          void syncNow().then((done) => {
            if (done) notify('Abgleich abgeschlossen.');
          })
        }
      >
        Jetzt abgleichen
      </Button>
      <p className="small muted">
        Automatisch beim Start, alle 5 Minuten und wenn das Gerät wieder online ist. Gleichzeitig
        weitergespielte Betriebstage werden nie gemischt: Die Dropbox-Fassung bleibt als
        Konfliktkopie in der Historie erhalten. Dropbox ersetzt keine Datensicherung.
      </p>
      {list.length > 0 && (
        <Notice tone="warning" title={`${list.length} Konflikt(e) zu entscheiden`}>
          <ul className="variant-list">
            {list.map((conflict) => (
              <li key={conflict.key} className="variant-list__item">
                <span>
                  {conflict.label} wurde auf zwei Geräten geändert
                  {conflict.remoteDeleted && ' (in Dropbox gelöscht)'}
                  {conflict.localDeleted && ' (hier gelöscht)'}.
                </span>
                <span className="button-row">
                  <Button
                    size="small"
                    onClick={() =>
                      void resolveConflict(repository.db, conflict.key, 'local')
                        .then(() => syncNow())
                        .catch(notifyError)
                    }
                  >
                    Diese Version behalten
                  </Button>
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() =>
                      void resolveConflict(repository.db, conflict.key, 'remote')
                        .then(() => syncNow())
                        .catch(notifyError)
                    }
                  >
                    Dropbox-Version übernehmen
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </Notice>
      )}
    </Panel>
  );
}
