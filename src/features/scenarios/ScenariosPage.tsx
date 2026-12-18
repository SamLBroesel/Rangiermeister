// Szenarien (docs/Szenarien.md): alle Szenarien mit Schwierigkeit, Dauer, Anzahl gespielt und
// Bestzeit; Info-Dialog mit Geschichte und Rangliste; Generieren mit Claude; Kampagnen.
// Mitgelieferte Szenarien werden beim Öffnen der Seite gegen die aktuelle Anlage geprüft und
// übernommen; Szenarien aus Betriebstagen entstehen in der Historie.
import { useEffect, useRef, useState } from 'react';
import { useClaudeApiKey } from '../../ai/claudeKey';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import {
  bestRun,
  builtInScenarioId,
  completedChapters,
  formatDuration,
  rankedRuns,
  scenarioOriginLabels,
  takeoverProblem,
  type Campaign,
  type Scenario,
} from '../../domain/session/scenario';
import type { Session } from '../../domain/session/session';
import { difficultyLabels } from '../../domain/shunting/order';
import { plural } from '../../domain/text';
import { builtInScenarios, type BuiltInScenario } from '../../library/scenarioLibrary';
import { findTrackSystem } from '../../library/trackSystems';
import { scenarioRepository, sessionRepository, useLiveQuery } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Button, Dialog, Notice, Panel, Tag, Toggle } from '../../ui/components';
import { DifficultyPlate } from '../orders/OrderCard';
import { GenerateDialog } from './GenerateDialog';
import {
  defaultScenarioFilter,
  durationRanges,
  isFiltered,
  loadScenarioFilter,
  matchesFilter,
  saveScenarioFilter,
  sortLabels,
  sortScenarios,
  type ScenarioFilter,
} from './scenarioFilter';
import { prepareBuiltIn } from './scenarioSources';

type Preparation = { status: 'failed'; message: string };

/**
 * Mitgelieferte Szenarien, die noch fehlen oder veraltet sind, im Hintergrund übernehmen. Je
 * Vorlage höchstens ein Versuch pro Seitenaufruf; nur Fehler werden als Zustand gemerkt. Die
 * Prüfungen laufen in zwei Warteschlangen (je ein Worker), damit viele neue Vorlagen schwächere
 * Geräte nicht mit parallelen Workern überlasten; die Testfahrt und das erste Szenario zuerst.
 */
const LANES = 2;
const FIRST = ['testfahrt', 'montagmorgen'];

function preparationOrder(): BuiltInScenario[] {
  const rank = (id: string) => (FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length);
  return [...builtInScenarios()].sort((a, b) => rank(a.builtInId) - rank(b.builtInId));
}

function useBuiltInPreparation(scenarios: readonly Scenario[] | null) {
  const started = useRef(new Set<string>());
  const consolidating = useRef(false);
  const lanes = useRef<Promise<void>[]>(Array.from({ length: LANES }, () => Promise.resolve()));
  const next = useRef(0);
  const [failures, setFailures] = useState<Record<string, Preparation>>({});
  useEffect(() => {
    if (!scenarios) return;
    // Doppel aus dem Abgleich (ältere Stände mit zufälliger ID) erst zusammenführen.
    const strays = scenarios.some(
      (scenario) => scenario.builtInId && scenario.id !== builtInScenarioId(scenario.builtInId),
    );
    if (strays) {
      if (consolidating.current) return;
      consolidating.current = true;
      void scenarioRepository
        .consolidateBuiltIns()
        .catch(notifyError)
        .finally(() => {
          consolidating.current = false;
        });
      return;
    }
    for (const builtIn of preparationOrder()) {
      const copy = scenarios.find(
        (scenario) => scenario.id === builtInScenarioId(builtIn.builtInId),
      );
      if (copy && (copy.builtInVersion ?? 0) >= builtIn.version) continue;
      if (started.current.has(builtIn.builtInId)) continue;
      started.current.add(builtIn.builtInId);
      const lane = next.current++ % LANES;
      lanes.current[lane] = (lanes.current[lane] ?? Promise.resolve()).then(() =>
        prepareBuiltIn(builtIn).then(
          () => undefined,
          (error: unknown) =>
            setFailures((old) => ({
              ...old,
              [builtIn.builtInId]: {
                status: 'failed',
                message: error instanceof Error ? error.message : String(error),
              },
            })),
        ),
      );
    }
  }, [scenarios]);
  return failures;
}

export function ScenariosPage() {
  const apiKey = useClaudeApiKey();
  const [generating, setGenerating] = useState(false);
  const [filter, setFilterState] = useState(loadScenarioFilter);
  const setFilter = (change: Partial<ScenarioFilter>) =>
    setFilterState((old) => {
      const next = { ...old, ...change };
      saveScenarioFilter(next);
      return next;
    });
  const data = useLiveQuery(
    async () => ({
      scenarios: await scenarioRepository.listScenarios(),
      campaigns: await scenarioRepository.listCampaigns(),
      sessions: await sessionRepository.listSessions(),
    }),
    'scenarios-page',
  );
  const preparation = useBuiltInPreparation(data.status === 'ready' ? data.value.scenarios : null);
  if (data.status === 'loading') return <p className="muted">Lädt …</p>;
  if (data.status === 'error') return <p role="alert">Szenarien konnten nicht geladen werden.</p>;
  const { scenarios, campaigns, sessions } = data.value;
  const running = sessions.some((session) => session.status === 'active');
  const pendingBuiltIns = builtInScenarios().filter(
    (builtIn) => !scenarios.some((scenario) => scenario.builtInId === builtIn.builtInId),
  );
  const filtered = isFiltered(filter);
  const ordered = sortScenarios(
    scenarios.filter((scenario) => matchesFilter(scenario, filter)),
    filter.sort,
    filter.direction,
  );
  // Noch nicht vorbereitete Vorlagen haben keine Kennzahlen: nur ohne Filter zeigen.
  const visiblePending = filtered ? [] : pendingBuiltIns;
  return (
    <>
      <PageHeader
        kicker="Spielbetrieb"
        title="Szenarien"
        description="Kleine Geschichten mit vorgegebener Startlage und aufeinander aufbauenden Aufträgen. Jeder Auftrag wird beim Spielen aus dem aktuellen Zustand neu gelöst und geprüft."
        actions={
          <Button
            variant="primary"
            disabled={!apiKey}
            title={
              apiKey
                ? undefined
                : 'Erst in den Einstellungen (Allgemein) einen Claude API-Key hinterlegen.'
            }
            onClick={() => setGenerating(true)}
          >
            Szenario generieren
          </Button>
        }
      />
      {running && (
        <Notice tone="warning">
          Es läuft ein Betriebstag. Erst beenden, dann ein Szenario starten.
        </Notice>
      )}
      <Panel title="Alle Szenarien">
        {scenarios.length > 0 && (
          <ScenarioFilterBar
            filter={filter}
            onChange={setFilter}
            shown={ordered.length}
            total={scenarios.length}
          />
        )}
        {scenarios.length === 0 && pendingBuiltIns.length === 0 ? (
          <p className="muted">
            Noch keine Szenarien. Szenarien lassen sich generieren oder in der Historie aus einem
            gespielten Betriebstag speichern.
          </p>
        ) : ordered.length === 0 && visiblePending.length === 0 ? (
          <p className="muted">Kein Szenario entspricht den Filtern.</p>
        ) : (
          <ul className="scenario-list">
            {visiblePending.map((builtIn) => (
              <PendingBuiltIn
                key={builtIn.builtInId}
                builtIn={builtIn}
                preparation={preparation[builtIn.builtInId]}
              />
            ))}
            {ordered.map((scenario) => (
              <ScenarioCard key={scenario.id} scenario={scenario} disabled={running} />
            ))}
          </ul>
        )}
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
      {generating && <GenerateDialog apiKey={apiKey} onClose={() => setGenerating(false)} />}
    </>
  );
}

function ScenarioFilterBar({
  filter,
  onChange,
  shown,
  total,
}: {
  filter: ScenarioFilter;
  onChange: (change: Partial<ScenarioFilter>) => void;
  shown: number;
  total: number;
}) {
  return (
    <div className="filter-bar" role="group" aria-label="Filter und Sortierung">
      <label className="select-inline">
        <span>Schwierigkeit</span>
        <select
          className="input"
          value={filter.difficulty}
          onChange={(event) =>
            onChange({ difficulty: event.target.value as ScenarioFilter['difficulty'] })
          }
        >
          <option value="all">alle</option>
          <option value="easy">{difficultyLabels.easy}</option>
          <option value="medium">{difficultyLabels.medium}</option>
          <option value="hard">{difficultyLabels.hard}</option>
        </select>
      </label>
      <label className="select-inline">
        <span>Dauer</span>
        <select
          className="input"
          value={filter.duration}
          onChange={(event) =>
            onChange({ duration: event.target.value as ScenarioFilter['duration'] })
          }
        >
          <option value="all">alle</option>
          {Object.entries(durationRanges).map(([value, range]) => (
            <option key={value} value={value}>
              {range.label}
            </option>
          ))}
        </select>
      </label>
      <label className="select-inline">
        <span>Gespielt</span>
        <select
          className="input"
          value={filter.played}
          onChange={(event) => onChange({ played: event.target.value as ScenarioFilter['played'] })}
        >
          <option value="all">alle</option>
          <option value="played">gespielt</option>
          <option value="unplayed">nicht gespielt</option>
        </select>
      </label>
      <label className="select-inline">
        <span>Herkunft</span>
        <select
          className="input"
          value={filter.origin}
          onChange={(event) => onChange({ origin: event.target.value as ScenarioFilter['origin'] })}
        >
          <option value="all">alle</option>
          <option value="builtIn">{scenarioOriginLabels.builtIn}</option>
          <option value="generated">{scenarioOriginLabels.generated}</option>
          <option value="session">{scenarioOriginLabels.session}</option>
        </select>
      </label>
      <label className="select-inline">
        <span>Sortierung</span>
        <select
          className="input"
          value={filter.sort}
          onChange={(event) => onChange({ sort: event.target.value as ScenarioFilter['sort'] })}
        >
          {Object.entries(sortLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="select-inline">
        <span>Richtung</span>
        <select
          className="input"
          value={filter.direction}
          onChange={(event) =>
            onChange({ direction: event.target.value as ScenarioFilter['direction'] })
          }
        >
          <option value="asc">aufsteigend</option>
          <option value="desc">absteigend</option>
        </select>
      </label>
      {(isFiltered(filter) || filter.sort !== 'standard' || filter.direction !== 'asc') && (
        <Button size="small" variant="ghost" onClick={() => onChange(defaultScenarioFilter)}>
          Zurücksetzen
        </Button>
      )}
      <span className="small muted" aria-live="polite">
        {shown === total
          ? plural(total, 'Szenario', 'Szenarien')
          : `${shown} von ${total} Szenarien`}
      </span>
    </div>
  );
}

async function start(
  scenario: Scenario,
  options: Parameters<typeof scenarioRepository.startScenario>[2],
) {
  const system = findTrackSystem(scenario.trackSystemId);
  if (!system) throw new Error(`Gleissystem „${scenario.trackSystemId}“ fehlt.`);
  await scenarioRepository.startScenario(scenario.id, system, options);
  notify(`Szenario „${scenario.name}“ vorbereitet. Fahrzeuge jetzt real aufstellen.`);
  navigate({ name: 'session' });
}

function PendingBuiltIn({
  builtIn,
  preparation,
}: {
  builtIn: BuiltInScenario;
  preparation: Preparation | undefined;
}) {
  return (
    <li className="scenario-card">
      <div className="scenario-card__main">
        <strong className="scenario-card__title">{builtIn.definition.title}</strong>
        <span className="scenario-card__tags">
          <Tag>{scenarioOriginLabels.builtIn}</Tag>
          <span className="small muted">{builtIn.layoutName}</span>
        </span>
        {preparation?.status === 'failed' ? (
          <Notice tone="warning">{preparation.message}</Notice>
        ) : (
          <span className="small muted" aria-live="polite">
            Wird gegen die aktuelle Anlage geprüft …
          </span>
        )}
      </div>
    </li>
  );
}

function ScenarioCard({ scenario, disabled }: { scenario: Scenario; disabled: boolean }) {
  const [info, setInfo] = useState(false);
  const runs = scenario.runs ?? [];
  const best = bestRun(runs);
  return (
    <li className="scenario-card">
      <div className="scenario-card__main">
        <strong className="scenario-card__title">{scenario.name}</strong>
        <span className="scenario-card__tags">
          {scenario.difficulty && <DifficultyPlate difficulty={scenario.difficulty} size="small" />}
          {scenario.durationMin !== undefined && <Tag>ca. {scenario.durationMin} Min.</Tag>}
          <Tag>{plural(scenario.steps.length, 'Auftrag', 'Aufträge')}</Tag>
          <Tag>{scenarioOriginLabels[scenario.origin ?? 'session']}</Tag>
          <span className="small muted">{scenario.layoutName}</span>
        </span>
        {scenario.intro && <p className="scenario-card__intro small">{scenario.intro}</p>}
      </div>
      <dl className="scenario-card__stats">
        <div>
          <dt>Gespielt</dt>
          <dd>{runs.length}×</dd>
        </div>
        <div>
          <dt>Bestzeit</dt>
          <dd>{best ? formatDuration(best.durationMs) : '–'}</dd>
        </div>
      </dl>
      <span className="button-row scenario-card__actions">
        <Button
          size="small"
          variant="primary"
          icon="play"
          disabled={disabled}
          title={disabled ? 'Es läuft ein Betriebstag.' : undefined}
          onClick={() => void start(scenario, {}).catch(notifyError)}
        >
          Starten
        </Button>
        <Button size="small" variant="ghost" icon="help" onClick={() => setInfo(true)}>
          Info
        </Button>
        {scenario.origin !== 'builtIn' && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => {
              if (
                !window.confirm(`Szenario „${scenario.name}“ mit allen gespielten Läufen löschen?`)
              )
                return;
              void scenarioRepository
                .deleteScenario(scenario.id)
                .then(() => notify('Szenario gelöscht.'))
                .catch(notifyError);
            }}
          >
            Löschen
          </Button>
        )}
      </span>
      {info && <ScenarioInfo scenario={scenario} onClose={() => setInfo(false)} />}
    </li>
  );
}

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
const timeFormat = new Intl.DateTimeFormat('de-DE', { timeStyle: 'short' });

function ScenarioInfo({ scenario, onClose }: { scenario: Scenario; onClose: () => void }) {
  const runs = rankedRuns(scenario.runs ?? []);
  return (
    <Dialog open title={scenario.name} onClose={onClose}>
      {scenario.intro && <p>{scenario.intro}</p>}
      <p className="small muted">
        {scenario.layoutName} · {plural(scenario.steps.length, 'Auftrag', 'Aufträge')} ·{' '}
        {plural(scenario.vehicles.length, 'Fahrzeug', 'Fahrzeuge')}
        {scenario.difficulty && ` · ${difficultyLabels[scenario.difficulty]}`}
        {scenario.durationMin !== undefined && ` · ca. ${scenario.durationMin} Min.`}
      </p>
      <h3>Gespielte Läufe</h3>
      {runs.length === 0 ? (
        <p className="muted">Noch nicht gespielt.</p>
      ) : (
        <table className="history-table ranking">
          <thead>
            <tr>
              <th scope="col">Platz</th>
              <th scope="col">Nr.</th>
              <th scope="col">Name</th>
              <th scope="col">Datum</th>
              <th scope="col">Uhrzeit</th>
              <th scope="col">Dauer</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.sessionId}>
                <td>{run.rank ?? '–'}</td>
                <td>{run.number}</td>
                <td>{run.playerName ?? '–'}</td>
                <td>{dateFormat.format(new Date(run.startedAt))}</td>
                <td>{timeFormat.format(new Date(run.startedAt))}</td>
                <td>
                  {formatDuration(run.durationMs)}
                  {run.rank === null && (
                    <span className="small muted">
                      {' '}
                      ({plural(run.skippedSteps, 'Auftrag', 'Aufträge')} übersprungen)
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="small muted">
        Dauer von der Bestätigung der Aufstellung bis zum Abschluss des letzten Auftrags. Läufe mit
        übersprungenem Auftrag zählen als gespielt, aber ohne Ranglistenplatz.
      </p>
    </Dialog>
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
        {campaign.scenarioIds.length}. Der Endzustand eines Kapitels wird nur übernommen, wenn das
        ausdrücklich gewählt ist.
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
