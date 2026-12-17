import { useEffect, useState } from 'react';
import { useTheme } from '../../app/theme';
import { requestPersistentStorage } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Button, Icon, Notice, Panel } from '../../ui/components';
import { BackupPanel } from './BackupPanel';
import { ClaudePanel } from './ClaudePanel';
import { DropboxPanel } from './DropboxPanel';
import { EventFrequencyPanel } from './EventFrequencyPanel';
import { TraitFrequencyPanel } from './TraitFrequencyPanel';
import { SyncPanel } from './SyncPanel';

interface StorageInfo {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

type SettingsTab = 'traits' | 'events' | 'general';
const tabs: readonly { id: SettingsTab; label: string }[] = [
  { id: 'traits', label: 'Lokeigenschaften' },
  { id: 'events', label: 'Ereignisse' },
  { id: 'general', label: 'Allgemein' },
];

function formatMb(bytes: number | null): string {
  return bytes === null ? 'unbekannt' : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function useStorageInfo(): [StorageInfo, () => void] {
  const [info, setInfo] = useState<StorageInfo>({ usage: null, quota: null, persisted: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
      const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
      if (!cancelled)
        setInfo({ usage: estimate?.usage ?? null, quota: estimate?.quota ?? null, persisted });
    })();
    return () => {
      cancelled = true;
    };
  }, [tick]);
  return [info, () => setTick((value) => value + 1)];
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [storage, refreshStorage] = useStorageInfo();
  const [tab, setTab] = useState<SettingsTab>('traits');
  return (
    <>
      <PageHeader kicker="System" title="Einstellungen" />
      <div className="tabs" role="tablist" aria-label="Einstellungen">
        {tabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`settings-tab-${entry.id}`}
            aria-selected={tab === entry.id}
            aria-controls="settings-tabpanel"
            className={`tabs__tab${tab === entry.id ? ' is-active' : ''}`}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <div
        className="stack settings-stack"
        role="tabpanel"
        id="settings-tabpanel"
        aria-labelledby={`settings-tab-${tab}`}
      >
        {tab === 'traits' && <TraitFrequencyPanel />}
        {tab === 'events' && <EventFrequencyPanel />}
        {tab === 'general' && (
          <>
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
            </Panel>
            <Panel title="Lokaler Speicher">
              <dl className="props props--inline">
                <dt>Belegt</dt>
                <dd>
                  {formatMb(storage.usage)} von {formatMb(storage.quota)}
                </dd>
                <dt>Dauerhaft</dt>
                <dd>
                  {storage.persisted === null ? 'unbekannt' : storage.persisted ? 'ja' : 'nein'}
                </dd>
              </dl>
              {storage.persisted === false && (
                <Button
                  size="small"
                  onClick={() => {
                    void requestPersistentStorage().then(refreshStorage);
                  }}
                >
                  Dauerhaften Speicher anfordern
                </Button>
              )}
              <Notice plain>
                Alle Daten liegen auf diesem Gerät. Ohne dauerhaften Speicher kann der Browser sie
                bei Speichermangel löschen. Daher regelmäßig eine Sicherung exportieren.
              </Notice>
            </Panel>
            <BackupPanel />
            <DropboxPanel />
            <SyncPanel />
            <ClaudePanel />
            <Panel title="Über Rangiermeister">
              <dl className="props props--inline">
                <dt>Version</dt>
                <dd>
                  {__APP_VERSION__} ({__BUILD_COMMIT__})
                </dd>
              </dl>
            </Panel>
          </>
        )}
      </div>
    </>
  );
}
