import { useDemo } from '../app/DemoContext';
import { useTheme } from '../app/theme';
import { PageHeader } from '../components/AppShell';
import {
  Badge,
  Button,
  DemoTag,
  Icon,
  Notice,
  Panel,
  Segmented,
  Stepper,
  Toggle,
} from '../components/ui';
import type { Difficulty } from '../model/types';

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { settings, updateSettings, notify } = useDemo();
  return (
    <>
      <PageHeader kicker="System" title="Einstellungen" />
      <div className="two-col">
        <div className="stack">
          <Panel title="Darstellung">
            <div className="theme-choice">
              <button
                type="button"
                className={`theme-preview theme-preview--light${theme === 'light' ? ' is-selected' : ''}`}
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
              >
                <span className="theme-preview__swatch" aria-hidden="true" />
                <span>
                  <Icon name="light" size={18} /> Pergament (hell)
                </span>
              </button>
              <button
                type="button"
                className={`theme-preview theme-preview--dark${theme === 'dark' ? ' is-selected' : ''}`}
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
              >
                <span className="theme-preview__swatch" aria-hidden="true" />
                <span>
                  <Icon name="moon" size={18} /> Nacht (dunkel)
                </span>
              </button>
            </div>
            <p className="small muted">
              Der Nachtmodus eignet sich auch für das Ereignis „Nachtschicht“ bei reduziertem
              Raumlicht.
            </p>
          </Panel>

          <Panel title="Aufträge">
            <div className="inline-field">
              <span>Anzahl angebotener Aufträge</span>
              <Stepper
                label="Anzahl angebotener Aufträge"
                value={settings.offerCount}
                min={1}
                max={5}
                onChange={(offerCount) => updateSettings({ offerCount })}
              />
            </div>
            <div className="field">
              <span className="field__label">Schwierigkeitsfilter</span>
              <Segmented<Difficulty | 'Alle'>
                label="Schwierigkeitsfilter"
                value={settings.difficultyFilter}
                onChange={(difficultyFilter) => updateSettings({ difficultyFilter })}
                options={[
                  { value: 'Alle', label: 'Automatisch' },
                  { value: 'Leicht', label: 'Leicht' },
                  { value: 'Mittel', label: 'Mittel' },
                  { value: 'Schwer', label: 'Schwer' },
                ]}
              />
              <span className="field__hint">
                Schwellen sind Entwurfswerte und werden in Testspielen kalibriert.
              </span>
            </div>
            <Toggle
              label="Musterlösung sofort anzeigen"
              description="Standard: verborgen, schrittweise aufdeckbar."
              checked={settings.revealSolutionByDefault}
              onChange={(revealSolutionByDefault) => updateSettings({ revealSolutionByDefault })}
            />
            <Toggle
              label="Zwischenstände erfassen"
              description="Optional während eines Auftrags."
              checked={settings.captureIntermediateStates}
              onChange={(captureIntermediateStates) =>
                updateSettings({ captureIntermediateStates })
              }
            />
            <Toggle
              label="Vor Zustandsänderungen nachfragen"
              description="Änderungen am realen Zustand nur nach Bestätigung."
              checked={settings.confirmBeforeStateChange}
              onChange={() =>
                notify(
                  'Diese Sicherheitsabfrage ist verbindlich und kann nicht abgeschaltet werden.',
                )
              }
            />
          </Panel>
        </div>

        <div className="stack">
          <Panel title="Synchronisierung" actions={<DemoTag>Phase 7</DemoTag>}>
            <div className="sync-row">
              <Icon name="cloud" size={28} />
              <div>
                <strong>Dropbox</strong>
                <p className="small muted">
                  Optional. Ohne Anmeldung ist alles lokal spielbar. Anmeldung per OAuth mit PKCE,
                  nur App-Ordner.
                </p>
                {settings.dropboxDemoConnected ? (
                  <Badge kind="positive" icon="check">
                    Verbunden (Demo)
                  </Badge>
                ) : (
                  <Badge kind="neutral">Nicht verbunden</Badge>
                )}
              </div>
            </div>
            <div className="button-row">
              <Button
                icon="cloud"
                onClick={() => {
                  updateSettings({ dropboxDemoConnected: !settings.dropboxDemoConnected });
                  notify(
                    settings.dropboxDemoConnected
                      ? 'Abgemeldet (Demo). Lokale Daten bleiben erhalten.'
                      : 'Simulierte Verbindung – in Phase 0 findet keine Anmeldung statt.',
                  );
                }}
              >
                {settings.dropboxDemoConnected ? 'Abmelden' : 'Mit Dropbox verbinden'}
              </Button>
              <Button
                variant="ghost"
                icon="undo"
                disabled={!settings.dropboxDemoConnected}
                onClick={() => notify('Abgleich simuliert: keine Konflikte.')}
              >
                Jetzt abgleichen
              </Button>
            </div>
          </Panel>

          <Panel title="Daten">
            <p className="small">
              Export als versioniertes JSON mit Bildern; Import mit Prüfung und Vorschau. Dropbox
              ersetzt kein Backup.
            </p>
            <div className="button-row">
              <Button icon="export" onClick={() => notify('Export folgt in Phase 7.')}>
                Exportieren
              </Button>
              <Button icon="export" onClick={() => notify('Import folgt in Phase 7.')}>
                Importieren
              </Button>
            </div>
            <Notice>
              Der Browser kann lokale Daten bei Speichermangel löschen. Regelmäßiger Export wird
              empfohlen.
            </Notice>
          </Panel>

          <Panel title="Über Rangiermeister">
            <dl className="props props--inline">
              <dt>Version</dt>
              <dd>
                {__APP_VERSION__} ({__BUILD_COMMIT__})
              </dd>
              <dt>Stand</dt>
              <dd>Phase 0 – Design-Dummy</dd>
              <dt>Daten</dt>
              <dd>Nur im Arbeitsspeicher; Anzeigemodus lokal gemerkt</dd>
            </dl>
            <p className="small muted">
              Keine Hardwaresteuerung, keine KI-Pflicht, keine Punkte. Logos realer Betreiber vor
              Veröffentlichung rechtlich prüfen.
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}
