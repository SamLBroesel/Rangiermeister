// Abschlussseite eines Szenarios: Dauer und Ranglistenplatz dieses Laufs, Name für die Rangliste,
// danach frei weiterspielen (Szenario endet, Zustand bleibt) oder den Betriebstag abschließen.
import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import { formatDuration, rankedRuns } from '../../domain/session/scenario';
import type { Session, SessionScenario } from '../../domain/session/session';
import { plural } from '../../domain/text';
import {
  gameRepository,
  scenarioRepository,
  sessionRepository,
  useLiveQuery,
} from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Button, Field, Panel, StatTile } from '../../ui/components';
import { lastPlayerName, rememberPlayerName } from './playerName';

export function ScenarioFinish({
  session,
  scenario,
}: {
  session: Session;
  scenario: SessionScenario;
}) {
  const stored = useLiveQuery(
    () => scenarioRepository.getScenario(scenario.scenarioId),
    `scenario-${scenario.scenarioId}-${session.revision}`,
  );
  const [name, setName] = useState(lastPlayerName);
  const [busy, setBusy] = useState(false);
  const runs = stored.status === 'ready' && stored.value ? rankedRuns(stored.value.runs ?? []) : [];
  const run = runs.find((entry) => entry.sessionId === session.id) ?? null;
  const rated = runs.filter((entry) => entry.rank !== null).length;

  async function finish(action: 'continue' | 'end') {
    setBusy(true);
    try {
      rememberPlayerName(name);
      if (run) await scenarioRepository.nameRun(scenario.scenarioId, session.id, name);
      if (action === 'continue') {
        await gameRepository.continueAfterScenario(session.id, session.revision);
        notify('Szenario beendet. Der Betriebstag geht mit der aktuellen Aufstellung weiter.');
      } else {
        await sessionRepository.endSession(session.id, session.revision);
        notify('Betriebstag abgeschlossen. Die letzte Aufstellung bleibt gespeichert.');
      }
      navigate({ name: 'session' });
    } catch (error) {
      notifyError(error);
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader kicker="Auftragsübersicht" title="Spielende erreicht" />
      <Panel title={`Szenario „${scenario.name}“ abgeschlossen`}>
        {scenario.outro && <p className="scenario-story">{scenario.outro}</p>}
        {stored.status === 'ready' && (
          <div className="stat-row" aria-label="Zusammenfassung">
            {run ? (
              <>
                <StatTile
                  label="Dauer"
                  value={formatDuration(run.durationMs)}
                  hint={`Lauf Nr. ${run.number}`}
                />
                <StatTile
                  label="Ranglistenplatz"
                  value={run.rank === null ? '–' : `${run.rank}.`}
                  hint={
                    run.rank === null
                      ? `ohne Platz, ${plural(run.skippedSteps, 'Auftrag', 'Aufträge')} übersprungen`
                      : run.rank === 1 && rated > 1
                        ? `neue Bestzeit, von ${rated} Läufen`
                        : `von ${plural(rated, 'Lauf', 'Läufen')}`
                  }
                />
              </>
            ) : (
              <p className="muted">
                Für diesen Lauf gibt es keinen Ranglisteneintrag (Szenario nicht mehr vorhanden).
              </p>
            )}
          </div>
        )}
        {run && (
          <Field label="Name für die Rangliste">
            {(id) => (
              <input
                id={id}
                className="input"
                value={name}
                maxLength={40}
                autoComplete="nickname"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
        )}
        <div className="button-row">
          <Button
            variant="primary"
            icon="play"
            disabled={busy}
            onClick={() => void finish('continue')}
          >
            Betriebstag fortsetzen
          </Button>
          <Button icon="check" disabled={busy} onClick={() => void finish('end')}>
            Betriebstag abschließen
          </Button>
        </div>
        <p className="small muted">
          „Betriebstag fortsetzen“ beendet das Szenario; danach gibt es wieder normale Aufträge mit
          der aktuellen Aufstellung. „Betriebstag abschließen“ beendet den Betriebstag; die letzte
          Aufstellung bleibt als Zustand der Anlage gespeichert.
        </p>
      </Panel>
    </>
  );
}
