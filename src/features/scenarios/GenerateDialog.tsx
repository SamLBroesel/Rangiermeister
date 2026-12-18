// Szenario mit Claude generieren: Anlage, Schwierigkeit, Dauer, Loks (optional eine bestimmte Lok,
// die mitfahren muss) und optionales Thema wählen.
// Claude liefert Geschichte und Ziele, der Solver prüft im Worker; gespeichert wird nur ein
// geprüftes Szenario.
import { useEffect, useRef, useState } from 'react';
import { notify } from '../../app/toasts';
import { durationChoices, type DurationChoice } from '../../domain/session/scenarioDefinition';
import { difficultyLabels, type Difficulty } from '../../domain/shunting/order';
import { contentOf } from '../../domain/track/layout';
import { repository, scenarioRepository, useLiveQuery } from '../../storage/instance';
import { Button, Dialog, Field, Notice, Segmented, Stepper } from '../../ui/components';
import { compileInWorker, travelInWorker } from './compileInWorker';
import { draftFromCompiled, eligibleFleet, releasedLayouts } from './scenarioSources';

type Phase =
  { status: 'idle' } | { status: 'running'; text: string } | { status: 'failed'; message: string };

type Sdk = typeof import('@anthropic-ai/sdk').default;

function errorText(error: unknown, Anthropic: Sdk | null): string {
  if (error instanceof DOMException && error.name === 'AbortError') return 'Abgebrochen.';
  if (!Anthropic) return error instanceof Error ? error.message : String(error);
  if (error instanceof Anthropic.APIUserAbortError) return 'Abgebrochen.';
  if (error instanceof Anthropic.AuthenticationError) {
    return 'Der API-Key wurde abgelehnt. Bitte in den Einstellungen prüfen.';
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return 'Der API-Key hat keinen Zugriff auf das Modell.';
  }
  if (error instanceof Anthropic.RateLimitError) {
    return 'Zu viele Anfragen oder kein Guthaben mehr. Bitte später erneut versuchen.';
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return 'Claude ist nicht erreichbar. Besteht eine Internetverbindung?';
  }
  if (error instanceof Anthropic.APIError)
    return `Claude meldet einen Fehler (${error.status ?? '?'}).`;
  return error instanceof Error ? error.message : String(error);
}

export function GenerateDialog({ apiKey, onClose }: { apiKey: string; onClose: () => void }) {
  const data = useLiveQuery(
    async () => ({
      layouts: releasedLayouts(await repository.listLayouts()),
      fleet: eligibleFleet(await repository.listVehicles()),
    }),
    'generate-scenario',
  );
  const [layoutId, setLayoutId] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [duration, setDuration] = useState<DurationChoice>('medium');
  const [locomotiveCount, setLocomotiveCount] = useState(1);
  const [requiredLoco, setRequiredLoco] = useState('');
  const [theme, setTheme] = useState('');
  const [phase, setPhase] = useState<Phase>({ status: 'idle' });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const ready = data.status === 'ready' ? data.value : null;
  const layout = ready?.layouts.find((entry) => entry.id === layoutId) ?? ready?.layouts[0];
  const locos = ready?.fleet.filter((vehicle) => vehicle.kind === 'locomotive') ?? [];
  const locoCount = locos.length;
  const requiredLocomotiveId = locos.some((loco) => loco.id === requiredLoco) ? requiredLoco : '';
  const running = phase.status === 'running';

  const run = async () => {
    if (!layout || !ready) return;
    const controller = new AbortController();
    abort.current = controller;
    const content = contentOf(layout);
    const fleet = ready.fleet;
    let sdk: Sdk | null = null;
    try {
      // Claude-SDK erst beim Generieren laden (hält das Hauptbundle klein).
      const [{ generateScenario }, loaded] = await Promise.all([
        import('../../ai/claudeScenario'),
        import('@anthropic-ai/sdk'),
      ]);
      sdk = loaded.default;
      setPhase({
        status: 'running',
        text: 'Die Anlage wird vermessen (Fahrten zwischen den Standorten) …',
      });
      const travel = await travelInWorker(
        { content, trackSystemId: layout.trackSystemId, fleet },
        controller.signal,
      );
      const result = await generateScenario({
        apiKey,
        content,
        layoutName: layout.name,
        fleet,
        difficulty,
        duration,
        locomotiveCount,
        ...(requiredLocomotiveId ? { requiredLocomotiveId } : {}),
        theme,
        travel,
        compile: (definition) =>
          compileInWorker(
            { definition, content, trackSystemId: layout.trackSystemId, fleet },
            controller.signal,
          ),
        onStatus: (text) => setPhase({ status: 'running', text }),
        signal: controller.signal,
      });
      if (!result.ok) {
        setPhase({
          status: 'failed',
          message: `Nach ${result.attempts} Versuchen kein geprüftes Szenario: ${result.message}`,
        });
        return;
      }
      await scenarioRepository.addScenario(
        draftFromCompiled(result.compiled, {
          definition: result.definition,
          layoutId: layout.id,
          layoutName: layout.name,
          trackSystemId: layout.trackSystemId,
          content,
          origin: 'generated',
        }),
      );
      notify(
        `Szenario „${result.definition.title}“ gespeichert (${difficultyLabels[result.compiled.difficulty]}, ca. ${result.compiled.durationMin} Min.; ${result.usage.inputTokens + result.usage.outputTokens} Tokens).`,
      );
      onClose();
    } catch (error) {
      setPhase({ status: 'failed', message: errorText(error, sdk) });
    } finally {
      abort.current = null;
    }
  };

  return (
    <Dialog
      open
      title="Szenario generieren"
      onClose={() => {
        abort.current?.abort();
        onClose();
      }}
      footer={
        running ? (
          <Button variant="ghost" onClick={() => abort.current?.abort()}>
            Abbrechen
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={!layout || locoCount === 0}
            onClick={() => void run()}
          >
            Generieren
          </Button>
        )
      }
    >
      {data.status === 'loading' && <p className="muted">Lädt …</p>}
      {ready && ready.layouts.length === 0 && (
        <Notice tone="warning">Es gibt keine freigegebene Anlage.</Notice>
      )}
      {ready && layout && (
        <fieldset className="stack generate-form" disabled={running}>
          <Field label="Anlage">
            {(id) => (
              <select
                id={id}
                className="input"
                value={layout.id}
                onChange={(event) => setLayoutId(event.target.value)}
              >
                {ready.layouts.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="field">
            <span className="field__label">Schwierigkeit</span>
            <Segmented
              label="Schwierigkeit"
              value={difficulty}
              onChange={setDifficulty}
              options={(['easy', 'medium', 'hard'] as const).map((value) => ({
                value,
                label: difficultyLabels[value],
              }))}
            />
          </div>
          <div className="field">
            <span className="field__label">Dauer</span>
            <Segmented
              label="Dauer"
              value={duration}
              onChange={setDuration}
              options={(['short', 'medium', 'long'] as const).map((value) => ({
                value,
                label: durationChoices[value].label,
              }))}
            />
          </div>
          <div className="field">
            <span className="field__label">Loks</span>
            <Stepper
              label="Loks"
              value={Math.min(locomotiveCount, Math.max(1, locoCount))}
              min={1}
              max={Math.max(1, Math.min(3, locoCount))}
              onChange={setLocomotiveCount}
            />
          </div>
          <Field
            label="Diese Lok fährt mit (optional)"
            hint="Claude muss die gewählte Lok im Szenario einsetzen."
          >
            {(id) => (
              <select
                id={id}
                className="input"
                value={requiredLocomotiveId}
                onChange={(event) => setRequiredLoco(event.target.value)}
              >
                <option value="">beliebig</option>
                {locos.map((loco) => (
                  <option key={loco.id} value={loco.id}>
                    {loco.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field
            label="Thema (optional)"
            hint="Zum Beispiel „Kohle für den Winter“ oder „Stau am Tanklager“."
          >
            {(id) => (
              <input
                id={id}
                className="input"
                maxLength={120}
                value={theme}
                onChange={(event) => setTheme(event.target.value)}
              />
            )}
          </Field>
        </fieldset>
      )}
      {phase.status === 'running' && (
        <p aria-live="polite" className="generate-status">
          {phase.text}
        </p>
      )}
      {phase.status === 'failed' && <Notice tone="warning">{phase.message}</Notice>}
      <p className="small muted">
        Anlage, Fahrzeugnamen und Wünsche gehen an Claude (Anthropic); jede Generierung kostet
        API-Guthaben. Das Ergebnis wird vor dem Speichern Schritt für Schritt mit dem Solver
        geprüft.
      </p>
    </Dialog>
  );
}
