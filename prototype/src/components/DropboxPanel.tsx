import { useState } from 'react';
import { useDemo } from '../app/DemoContext';
import {
  describeDropboxError,
  dropboxClient,
  dropboxSession,
  redirectUri,
  testDropboxConnection,
  useDropboxState,
  useLastDropboxEvent,
  type ConnectionTestResult,
} from '../dropbox/instance';
import { Badge, Button, DemoTag, Icon, Notice, Panel } from './ui';

const authErrorTexts: Record<string, string> = {
  access_denied: 'Die Anmeldung wurde in Dropbox abgebrochen.',
  state_mismatch: 'Der Rücksprung passte nicht zur gestarteten Anmeldung. Bitte erneut verbinden.',
  invalid_grant: 'Die Anmeldung ist abgelaufen oder wurde widerrufen. Bitte neu verbinden.',
};

/** Echte Dropbox-Verbindung (Einrichtung): Anmelden, Verbindung prüfen, Abmelden. Kein Abgleich. */
export function DropboxPanel() {
  const { notify } = useDemo();
  const state = useDropboxState();
  const lastEvent = useLastDropboxEvent();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConnectionTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authError =
    lastEvent?.type === 'error' && state.status !== 'connected'
      ? (authErrorTexts[lastEvent.code] ?? `Anmeldung fehlgeschlagen (${lastEvent.code}).`)
      : null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(describeDropboxError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Dropbox" actions={<DemoTag>Abgleich ab Phase 7</DemoTag>}>
      <div className="sync-row">
        <Icon name="cloud" size={28} />
        <div>
          <p className="small muted">
            Optional. Ohne Anmeldung ist alles lokal spielbar. Anmeldung per OAuth mit PKCE, Zugriff
            nur auf den eigenen App-Ordner. Spieldaten werden noch nicht abgeglichen.
          </p>
          {!dropboxSession ? (
            <Badge kind="neutral">Nicht eingerichtet</Badge>
          ) : state.status === 'connected' ? (
            <Badge kind="positive" icon="check">
              Verbunden
            </Badge>
          ) : state.status === 'connecting' ? (
            <Badge kind="neutral">Anmeldung läuft …</Badge>
          ) : (
            <Badge kind="neutral">Nicht verbunden</Badge>
          )}
        </div>
      </div>

      {!dropboxSession ? (
        <Notice>
          Für diesen Build ist kein Dropbox-App-Key gesetzt (Variable VITE_DROPBOX_APP_KEY). Alles
          andere funktioniert ohne Dropbox.
        </Notice>
      ) : (
        <>
          <div className="button-row">
            {state.status === 'connected' ? (
              <>
                <Button
                  icon="check"
                  disabled={busy || !dropboxClient}
                  onClick={() =>
                    void run(async () => {
                      if (!dropboxClient) return;
                      setResult(await testDropboxConnection(dropboxClient));
                      notify('Dropbox-Verbindung geprüft: Lesen und Schreiben funktionieren.');
                    })
                  }
                >
                  Verbindung prüfen
                </Button>
                <Button
                  variant="ghost"
                  icon="close"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await dropboxSession?.disconnect();
                      setResult(null);
                      notify('Von Dropbox abgemeldet. Lokale Daten bleiben erhalten.');
                    })
                  }
                >
                  Abmelden
                </Button>
              </>
            ) : (
              <Button
                icon="cloud"
                disabled={busy || state.status === 'connecting'}
                onClick={() =>
                  void run(async () => {
                    await dropboxSession?.startLogin();
                  })
                }
              >
                Mit Dropbox verbinden
              </Button>
            )}
          </div>
          {result && state.status === 'connected' && (
            <dl className="props props--inline">
              <dt>Konto</dt>
              <dd>{result.accountName}</dd>
              <dt>E-Mail</dt>
              <dd>{result.email}</dd>
              <dt>App-Ordner</dt>
              <dd>
                {result.appFolderEntries} {result.appFolderEntries === 1 ? 'Eintrag' : 'Einträge'},
                Testdatei geschrieben und gelesen
              </dd>
            </dl>
          )}
          {(error ?? authError) && <Notice tone="warning">{error ?? authError}</Notice>}
          <p className="small muted">Rücksprungadresse dieser Installation: {redirectUri()}</p>
        </>
      )}
    </Panel>
  );
}
