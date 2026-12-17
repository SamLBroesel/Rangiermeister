// Claude-Zugang für das Generieren von Szenarien: API-Key aus der Claude Console, nur auf diesem
// Gerät gespeichert (nicht synchronisiert, nicht in Sicherungen).
import { useState } from 'react';
import { maskKey, setClaudeApiKey, useClaudeApiKey } from '../../ai/claudeKey';
import { notify } from '../../app/toasts';
import { Button, Field, Notice, Panel } from '../../ui/components';

export function ClaudePanel() {
  const stored = useClaudeApiKey();
  const [draft, setDraft] = useState('');
  return (
    <Panel title="Claude (Szenarien generieren)">
      {stored ? (
        <p className="small">
          API-Key hinterlegt: <code>{maskKey(stored)}</code>
        </p>
      ) : (
        <p className="small muted">
          Kein API-Key hinterlegt. Ohne Key lassen sich keine Szenarien generieren.
        </p>
      )}
      <Field
        label={stored ? 'Neuen API-Key eintragen' : 'API-Key'}
        hint="Aus der Claude Console (platform.claude.com → API Keys). Ein Claude-Abo (claude.ai) gilt hier nicht."
      >
        {(id) => (
          <input
            id={id}
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        )}
      </Field>
      <div className="button-row">
        <Button
          variant="primary"
          disabled={!draft.trim()}
          onClick={() => {
            setClaudeApiKey(draft);
            setDraft('');
            notify('API-Key gespeichert.');
          }}
        >
          Speichern
        </Button>
        {stored && (
          <Button
            variant="ghost"
            onClick={() => {
              setClaudeApiKey('');
              notify('API-Key entfernt.');
            }}
          >
            Entfernen
          </Button>
        )}
      </div>
      <Notice plain>
        Der Key bleibt nur auf diesem Gerät: Er wird nicht mit Dropbox abgeglichen und steht nicht
        in Sicherungen. Beim Generieren gehen Anlage, Fahrzeugnamen und Wünsche an Claude
        (Anthropic); jede Generierung kostet API-Guthaben. Ein eigener Key mit Ausgabenlimit wird
        empfohlen.
      </Notice>
    </Panel>
  );
}
