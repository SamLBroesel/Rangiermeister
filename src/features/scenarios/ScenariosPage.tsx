// Szenarien und Kampagnen: starten, Kampagne anlegen, nächstes Kapitel (optional mit
// ausdrücklicher Übernahme des Endzustands). Szenarien entstehen in der Historie aus gespielten
// Betriebstagen.
import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import {
  completedChapters,
  takeoverProblem,
  type Campaign,
  type Scenario,
} from '../../domain/session/scenario';
import type { Session } from '../../domain/session/session';
import { plural } from '../../domain/text';
import { findTrackSystem } from '../../library/trackSystems';
import { scenarioRepository, sessionRepository, useLiveQuery } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Button, EmptyState, Notice, Panel, Tag, Toggle } from '../../ui/components';

export function ScenariosPage() {
  const data = useLiveQuery(
    async () => ({
      scenarios: await scenarioRepository.listScenarios(),
      campaigns: await scenarioRepository.listCampaigns(),
      sessions: await sessionRepository.listSessions(),
    }),
    'scenarios-page',
  );
  if (data.status === 'loading') return <p className="muted">Lädt …</p>;
  if (data.status === 'error') return <p role="alert">Szenarien konnten nicht geladen werden.</p>;
  const { scenarios, campaigns, sessions } = data.value;
  const running = sessions.some((session) => session.status === 'active');
  return (
    <>
      <PageHeader
        kicker="Spielbetrieb"
        title="Szenarien"
        description="Feste Startlage und Auftragsfolge. Jeder Szenarioauftrag wird beim Spielen aus dem aktuellen Zustand neu gelöst und geprüft."
      />
      {running && (
        <Notice tone="warning">
          Es läuft ein Betriebstag. Beende ihn, bevor du ein Szenario startest.
        </Notice>
      )}
      {scenarios.length === 0 ? (
        <EmptyState
          title="Noch keine Szenarien"
          action={<Button onClick={() => navigate({ name: 'history' })}>Zur Historie</Button>}
        >
          Spiele einen Betriebstag und speichere ihn in der Historie als Szenario: Die bestätigte
          Aufstellung wird zur Startlage, die erledigten Aufträge werden zur Auftragsfolge.
        </EmptyState>
      ) : (
        <>
          <Panel title="Szenarien">
            <ul className="variant-list">
              {scenarios.map((scenario) => (
                <ScenarioRow key={scenario.id} scenario={scenario} disabled={running} />
              ))}
            </ul>
          </Panel>
          {campaigns.map((campaign) => (
            <CampaignPanel
              key={campaign.id}
              campaign={campaign}
              scenarios={scenarios}
              sessions={sessions}
              disabled={running}
            />
          ))}
          <NewCampaign scenarios={scenarios} />
        </>
      )}
    </>
  );
}

async function start(
  scenario: Scenario,
  options: Parameters<typeof scenarioRepository.startScenario>[2],
) {
  const system = findTrackSystem(scenario.trackSystemId);
  if (!system) throw new Error(`Gleissystem „${scenario.trackSystemId}“ fehlt.`);
  await scenarioRepository.startScenario(scenario.id, system, options);
  notify(`Szenario „${scenario.name}“ vorbereitet. Stelle die Fahrzeuge jetzt real auf.`);
  navigate({ name: 'session' });
}

function ScenarioRow({ scenario, disabled }: { scenario: Scenario; disabled: boolean }) {
  return (
    <li className="variant-list__item">
      <span>
        <strong>{scenario.name}</strong>{' '}
        <span className="small muted">
          {scenario.layoutName} · {plural(scenario.steps.length, 'Auftrag', 'Aufträge')} ·{' '}
          {plural(scenario.vehicles.length, 'Fahrzeug', 'Fahrzeuge')}
        </span>
        {scenario.description && <span className="small"> – {scenario.description}</span>}
      </span>
      <span className="button-row">
        <Button
          size="small"
          variant="primary"
          icon="play"
          disabled={disabled}
          onClick={() => void start(scenario, {}).catch(notifyError)}
        >
          Starten
        </Button>
        <Button
          size="small"
          variant="ghost"
          onClick={() =>
            void scenarioRepository
              .deleteScenario(scenario.id)
              .then(() => notify('Szenario gelöscht.'))
              .catch(notifyError)
          }
        >
          Löschen
        </Button>
      </span>
    </li>
  );
}

function CampaignPanel({
  campaign,
  scenarios,
  sessions,
  disabled,
}: {
  campaign: Campaign;
  scenarios: readonly Scenario[];
  sessions: readonly Session[];
  disabled: boolean;
}) {
  const [takeover, setTakeover] = useState(true);
  const done = completedChapters(campaign.id, sessions);
  const chapter = done.length;
  const next = scenarios.find((s) => s.id === campaign.scenarioIds[chapter]);
  const previous = done.at(-1);
  const problem = previous && next ? takeoverProblem(previous, next) : null;
  const canTakeover = Boolean(previous && next && !problem);
  return (
    <Panel title={`Kampagne: ${campaign.name}`}>
      <p className="small">
        <Tag>Entwurf</Tag> Kapitel {Math.min(chapter + 1, campaign.scenarioIds.length)} von{' '}
        {campaign.scenarioIds.length}. Der Endzustand eines Kapitels wird nur übernommen, wenn du es
        ausdrücklich wählst.
      </p>
      <ol className="campaign-chapters">
        {campaign.scenarioIds.map((id, index) => (
          <li key={`${id}-${index}`}>
            {scenarios.find((s) => s.id === id)?.name ?? 'Szenario fehlt'}
            {index < chapter && ' ✓'}
          </li>
        ))}
      </ol>
      {next ? (
        <>
          {previous && (
            <Toggle
              label="Endzustand des vorigen Kapitels übernehmen"
              description={
                problem ?? 'Die Fahrzeuge bleiben stehen, wie das vorige Kapitel endete.'
              }
              checked={canTakeover && takeover}
              disabled={!canTakeover}
              onChange={setTakeover}
            />
          )}
          <Button
            variant="primary"
            icon="play"
            disabled={disabled}
            onClick={() =>
              void start(next, {
                campaign: { campaignId: campaign.id, name: campaign.name, chapter },
                ...(canTakeover && takeover && previous
                  ? { takeoverFromSessionId: previous.id }
                  : {}),
              }).catch(notifyError)
            }
          >
            Kapitel {chapter + 1} starten
          </Button>
        </>
      ) : (
        <Notice tone="success">Kampagne abgeschlossen.</Notice>
      )}
      <Button
        variant="ghost"
        onClick={() =>
          void scenarioRepository
            .deleteCampaign(campaign.id)
            .then(() => notify('Kampagne gelöscht.'))
            .catch(notifyError)
        }
      >
        Kampagne löschen
      </Button>
    </Panel>
  );
}

function NewCampaign({ scenarios }: { scenarios: readonly Scenario[] }) {
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  if (scenarios.length < 2) return null;
  return (
    <Panel title="Neue Kampagne">
      <label className="select-inline">
        <span>Name</span>
        <input
          className="input"
          value={name}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <fieldset className="event-kinds">
        <legend>Szenarien in Reihenfolge der Auswahl</legend>
        {scenarios.map((scenario) => {
          const position = chosen.indexOf(scenario.id);
          return (
            <label key={scenario.id} className="event-kinds__item">
              <input
                type="checkbox"
                checked={position >= 0}
                onChange={(event) =>
                  setChosen((old) =>
                    event.target.checked
                      ? [...old, scenario.id]
                      : old.filter((id) => id !== scenario.id),
                  )
                }
              />
              {position >= 0 && `${position + 1}. `}
              {scenario.name}
            </label>
          );
        })}
      </fieldset>
      <Button
        variant="primary"
        disabled={chosen.length < 2 || !name.trim()}
        onClick={() =>
          void scenarioRepository
            .createCampaign(name, chosen)
            .then(() => {
              notify('Kampagne angelegt.');
              setName('');
              setChosen([]);
            })
            .catch(notifyError)
        }
      >
        Kampagne anlegen
      </Button>
    </Panel>
  );
}
