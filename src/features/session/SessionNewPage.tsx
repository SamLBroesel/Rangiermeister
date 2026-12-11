import { useMemo, useState } from 'react';
import { navigate } from '../../app/navigation';
import { hrefFor } from '../../app/router';
import { notifyError } from '../../app/toasts';
import type { Vehicle } from '../../domain/fleet/vehicle';
import { createRng, newSeed, parseD10, rollD10 } from '../../domain/random';
import {
  defaultLocomotiveCount,
  defaultTwoAxleShare,
  standardWagonBase,
  type SessionVehicle,
} from '../../domain/session/session';
import { sessionVehicleOf } from '../../domain/session/snapshot';
import type { Layout } from '../../domain/track/layout';
import { validateLayout } from '../../domain/track/validation';
import { generateSetup, setupCapacity } from '../../generator/setup';
import { sessionTraits } from '../../library/traits';
import { findTrackSystem } from '../../library/trackSystems';
import { repository, sessionRepository, useLiveQuery } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, EmptyState, Notice, Panel, Segmented, Stepper } from '../../ui/components';
import { gameModeLabels, type EndCondition, type GameMode } from '../../domain/session/gameState';
import { VehicleImage } from '../../ui/VehicleImage';
import { SetupView } from './SetupView';

const steps = ['Anlage', 'Fahrzeuge & Regeln', 'Aufstellung'] as const;
const traits = sessionTraits();

function StepIndicator({
  current,
  reachable,
  onSelect,
}: {
  current: number;
  reachable: number;
  onSelect: (step: number) => void;
}) {
  return (
    <ol className="wizard-steps" aria-label="Schritte der Spielvorbereitung">
      {steps.map((step, index) => (
        <li
          key={step}
          className={`wizard-steps__item${index === current ? ' is-current' : ''}${index < current ? ' is-done' : ''}`}
        >
          <button
            type="button"
            onClick={() => onSelect(index)}
            disabled={index > reachable}
            aria-current={index === current ? 'step' : undefined}
          >
            <span className="wizard-steps__number">{index < current ? '✓' : index + 1}</span>
            <span className="wizard-steps__label">{step}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function layoutState(layout: Layout): { ok: boolean; reason: string } {
  const system = findTrackSystem(layout.trackSystemId);
  if (!system) return { ok: false, reason: 'Gleissystem fehlt' };
  if (layout.status !== 'released')
    return { ok: false, reason: 'Entwurf – erst im Editor freigeben' };
  if (!validateLayout(layout, system).canRelease)
    return { ok: false, reason: 'Prüfung meldet Fehler' };
  return { ok: true, reason: '' };
}

export function SessionNewPage() {
  const data = useLiveQuery(async () => {
    const [layouts, vehicles, current] = await Promise.all([
      repository.listLayouts(),
      repository.listVehicles(),
      sessionRepository.currentSession(),
    ]);
    return { layouts, vehicles, current };
  }, 'session-new');

  if (data.status === 'loading') return <p className="muted">Lädt …</p>;
  if (data.status === 'error') return <p role="alert">Daten konnten nicht geladen werden.</p>;
  const { layouts, vehicles, current } = data.value;
  if (current?.status === 'active') {
    return (
      <EmptyState
        title="Es läuft bereits ein Betriebstag"
        action={
          <Button variant="primary" onClick={() => navigate({ name: 'session' })}>
            Zum laufenden Betriebstag
          </Button>
        }
      >
        Ein neuer Betriebstag kann erst beginnen, wenn der laufende beendet ist.
      </EmptyState>
    );
  }
  return <Wizard layouts={layouts} vehicles={vehicles} hasDraft={current?.status === 'setup'} />;
}

function Wizard({
  layouts,
  vehicles,
  hasDraft,
}: {
  layouts: Layout[];
  vehicles: Vehicle[];
  hasDraft: boolean;
}) {
  const [step, setStep] = useState(0);
  const [layoutId, setLayoutId] = useState<string | null>(
    () => layouts.find((layout) => layoutState(layout).ok)?.id ?? null,
  );
  const eligibility = useMemo(
    () => vehicles.map((vehicle) => ({ vehicle, result: sessionVehicleOf(vehicle) })),
    [vehicles],
  );
  const eligibleLocos = useMemo(
    () =>
      eligibility.flatMap((entry) =>
        entry.vehicle.kind === 'locomotive' && entry.result.eligible ? [entry.result.vehicle] : [],
      ),
    [eligibility],
  );
  const eligibleWagons = useMemo(
    () =>
      eligibility.flatMap((entry) =>
        entry.vehicle.kind === 'wagon' && entry.result.eligible ? [entry.result.vehicle] : [],
      ),
    [eligibility],
  );
  const excluded = eligibility.flatMap((entry) =>
    entry.result.eligible ? [] : [{ vehicle: entry.vehicle, reason: entry.result.reason }],
  );

  const [locoIds, setLocoIds] = useState<Set<string>>(
    () => new Set(eligibleLocos.map((vehicle) => vehicle.id)),
  );
  const [wagonIds, setWagonIds] = useState<Set<string>>(
    () => new Set(eligibleWagons.map((vehicle) => vehicle.id)),
  );
  const [locomotiveCount, setLocomotiveCount] = useState(() =>
    Math.max(1, Math.min(defaultLocomotiveCount, eligibleLocos.length)),
  );
  const [dieRoll, setDieRoll] = useState<number | null>(null);
  const [dieText, setDieText] = useState('');
  const [wagonOverride, setWagonOverride] = useState<number | null>(null);
  const [locoOverride, setLocoOverride] = useState<number | null>(null);
  const [twoAxlePercent, setTwoAxlePercent] = useState(Math.round(defaultTwoAxleShare * 100));
  const [seed, setSeed] = useState(newSeed);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<GameMode>('solo');
  const [endKind, setEndKind] = useState<EndCondition['kind']>('free');
  const [endOrders, setEndOrders] = useState(5);
  const [endMinutes, setEndMinutes] = useState(60);
  const endCondition: EndCondition =
    endKind === 'orders'
      ? { kind: 'orders', count: endOrders }
      : endKind === 'duration'
        ? { kind: 'duration', minutes: endMinutes }
        : { kind: 'free' };

  const layout = layouts.find((candidate) => candidate.id === layoutId) ?? null;
  const system = layout ? findTrackSystem(layout.trackSystemId) : undefined;
  const chosenLocos = useMemo(
    () => eligibleLocos.filter((vehicle) => locoIds.has(vehicle.id)),
    [eligibleLocos, locoIds],
  );
  const chosenWagons = useMemo(
    () => eligibleWagons.filter((vehicle) => wagonIds.has(vehicle.id)),
    [eligibleWagons, wagonIds],
  );
  const requestedWagons = dieRoll === null ? null : standardWagonBase + dieRoll;
  const wagonCount = wagonOverride ?? requestedWagons;
  const effectiveLocoCount = locoOverride ?? locomotiveCount;

  const result = useMemo(() => {
    if (!layout || !system || wagonCount === null) return null;
    return generateSetup({
      content: layout,
      system,
      locomotives: chosenLocos,
      wagons: chosenWagons,
      traits,
      locomotiveCount: effectiveLocoCount,
      wagonCount,
      twoAxleShare: twoAxlePercent / 100,
      seed,
    });
  }, [
    layout,
    system,
    chosenLocos,
    chosenWagons,
    effectiveLocoCount,
    wagonCount,
    twoAxlePercent,
    seed,
  ]);

  const reachable = !layout ? 0 : wagonCount === null || chosenLocos.length === 0 ? 1 : 2;

  const toggle = (set: Set<string>, id: string, update: (next: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update(next);
  };

  const roll = () => {
    const value = rollD10(createRng(newSeed()));
    setDieRoll(value);
    setDieText(String(value));
    setWagonOverride(null);
  };

  const accept = async () => {
    if (!layout || !system || result?.status !== 'ok' || wagonCount === null) return;
    setSaving(true);
    try {
      await sessionRepository.saveDraft({
        layoutId: layout.id,
        system,
        vehicles: [...chosenLocos, ...chosenWagons],
        traits,
        settings: {
          locomotiveCount: effectiveLocoCount,
          wagonCount,
          dieRoll,
          twoAxleShare: twoAxlePercent / 100,
          endCondition,
        },
        setup: result.setup,
        mode,
      });
      navigate({ name: 'session' });
    } catch (error) {
      notifyError(error);
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader kicker="Spielvorbereitung" title="Neuer Betriebstag" />
      {hasDraft && (
        <Notice tone="warning">
          Ein noch nicht bestätigter Aufstellungsentwurf wird beim Übernehmen ersetzt.
        </Notice>
      )}
      <StepIndicator current={step} reachable={reachable} onSelect={setStep} />

      {step === 0 && <LayoutStep layouts={layouts} selectedId={layoutId} onSelect={setLayoutId} />}

      {step === 1 && layout && system && (
        <div className="stack">
          <Panel title="Modus und Spielende">
            <div className="filter-bar">
              <Segmented<GameMode>
                label="Spielmodus"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'solo', label: gameModeLabels.solo },
                  { value: 'free', label: gameModeLabels.free },
                ]}
              />
              <Segmented<EndCondition['kind']>
                label="Spielende"
                value={endKind}
                onChange={setEndKind}
                options={[
                  { value: 'free', label: 'Frei' },
                  { value: 'orders', label: 'Nach Aufträgen' },
                  { value: 'duration', label: 'Nach Dauer' },
                ]}
              />
              {endKind === 'orders' && (
                <div className="inline-field">
                  <span>Aufträge</span>
                  <Stepper
                    label="Zahl der Aufträge bis Spielende"
                    value={endOrders}
                    min={1}
                    max={50}
                    onChange={setEndOrders}
                  />
                </div>
              )}
              {endKind === 'duration' && (
                <div className="inline-field">
                  <span>Minuten</span>
                  <Stepper
                    label="Spieldauer in Viertelstunden"
                    value={endMinutes / 15}
                    min={1}
                    max={32}
                    onChange={(quarters) => setEndMinutes(quarters * 15)}
                  />
                  <span>{endMinutes} min</span>
                </div>
              )}
            </div>
            <p className="small muted">
              {mode === 'free'
                ? 'Freier Betrieb: keine Pflichtaufträge; den Anlagenzustand pflegst du selbst. Aufträge lassen sich optional ziehen.'
                : 'Solo: Du wählst nacheinander Aufträge aus geprüften Angeboten.'}{' '}
              Die Dauer ist eine Spielendebedingung, keine Wertung. Abwechselnd, kooperativ und
              Szenarien folgen.
            </p>
          </Panel>
          <Panel title="Würfel und Wagenzahl">
            <p className="small">
              Standard: 7 + W10 Wagen (8–17). Würfeln oder das Ergebnis eines echten W10 eintragen;
              eine 0 zählt als 10.
            </p>
            <div className="die-result">
              <Button variant="primary" onClick={roll}>
                W10 würfeln
              </Button>
              <label className="select-inline">
                <span>Echter Würfel</span>
                <input
                  className="input"
                  inputMode="numeric"
                  maxLength={2}
                  value={dieText}
                  aria-describedby="die-hint"
                  onChange={(event) => {
                    setDieText(event.target.value);
                    setDieRoll(parseD10(event.target.value));
                    setWagonOverride(null);
                  }}
                />
              </label>
              {dieRoll !== null && (
                <span className="die" aria-live="polite">
                  {dieRoll}
                </span>
              )}
              <span id="die-hint" className="small">
                {dieRoll === null
                  ? dieText
                    ? 'Bitte 0–10 eingeben.'
                    : 'Noch nicht gewürfelt.'
                  : `${standardWagonBase} + ${dieRoll} = ${standardWagonBase + dieRoll} Wagen`}
                {wagonOverride !== null && ` · ausdrücklich verringert auf ${wagonOverride}`}
              </span>
            </div>
            <label className="field">
              <span className="field__label">Anteil zweiachsiger Wagen: {twoAxlePercent} %</span>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={twoAxlePercent}
                onChange={(event) => setTwoAxlePercent(Number(event.target.value))}
              />
              <span className="field__hint">
                Entwurfswert 60:40, wird in Testspielen kalibriert.
              </span>
            </label>
          </Panel>

          <Panel title="Loks">
            <div className="inline-field">
              <span>Anzahl Loks (je eine Eigenschaft)</span>
              <Stepper
                label="Anzahl Loks"
                value={locomotiveCount}
                min={1}
                max={Math.max(1, Math.min(5, chosenLocos.length))}
                onChange={(value) => {
                  setLocomotiveCount(value);
                  setLocoOverride(null);
                }}
              />
            </div>
            <VehiclePicker
              vehicles={eligibleLocos}
              selected={locoIds}
              onToggle={(id) => toggle(locoIds, id, setLocoIds)}
            />
            {eligibleLocos.length === 0 && (
              <p className="small">Keine einsatzbereite, vermessene Lok im Fuhrpark.</p>
            )}
          </Panel>

          <Panel title={`Wagen (${chosenWagons.length} von ${eligibleWagons.length} gewählt)`}>
            <VehiclePicker
              vehicles={eligibleWagons}
              selected={wagonIds}
              onToggle={(id) => toggle(wagonIds, id, setWagonIds)}
              dense
            />
          </Panel>

          {excluded.length > 0 && (
            <Notice title="Nicht verwendbar">
              {excluded.map((entry) => `${entry.vehicle.name} (${entry.reason})`).join(', ')}.
              Längen bitte im Fuhrpark eintragen.
            </Notice>
          )}
          <div className="button-row">
            <Button onClick={() => setStep(0)}>Zurück</Button>
            <Button variant="primary" disabled={reachable < 2} onClick={() => setStep(2)}>
              Aufstellung auslosen
            </Button>
          </div>
        </div>
      )}

      {step === 2 && layout && system && result && (
        <div className="stack">
          {result.status === 'insufficient' && (
            <Notice tone="warning" title="So viele Fahrzeuge passen nicht">
              <ul>
                {result.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
              <div className="button-row">
                {wagonCount !== null &&
                  result.capacity.maxWagons >= 1 &&
                  wagonCount > result.capacity.maxWagons && (
                    <Button
                      variant="primary"
                      onClick={() => setWagonOverride(result.capacity.maxWagons)}
                    >
                      Mit {result.capacity.maxWagons} Wagen aufstellen
                    </Button>
                  )}
                {effectiveLocoCount > result.capacity.maxLocomotives &&
                  result.capacity.maxLocomotives >= 1 && (
                    <Button
                      variant="primary"
                      onClick={() => setLocoOverride(result.capacity.maxLocomotives)}
                    >
                      Mit {result.capacity.maxLocomotives}{' '}
                      {result.capacity.maxLocomotives === 1 ? 'Lok' : 'Loks'} aufstellen
                    </Button>
                  )}
              </div>
            </Notice>
          )}
          {result.status === 'noFit' && <Notice tone="warning">{result.message}</Notice>}
          {result.status === 'ok' && (
            <>
              <Notice>
                Vorschau, noch nicht verbindlich. Nach dem Übernehmen stellst du die Fahrzeuge real
                auf und bestätigst danach.
              </Notice>
              <SetupView
                content={layout}
                system={system}
                vehicles={[...chosenLocos, ...chosenWagons]}
                traits={traits}
                placements={result.setup.placements}
                locomotives={result.setup.locomotives}
                compactedLocationIds={result.setup.compactedLocationIds}
              />
            </>
          )}
          <div className="button-row">
            <Button onClick={() => setStep(1)}>Zurück</Button>
            <Button icon="history" onClick={() => setSeed(newSeed())}>
              Neu auslosen
            </Button>
            <Button
              variant="primary"
              icon="check"
              disabled={result.status !== 'ok' || saving}
              onClick={() => void accept()}
            >
              Übernehmen und aufstellen
            </Button>
          </div>
        </div>
      )}

      {step === 0 && (
        <div className="button-row">
          <Button variant="primary" disabled={!layout} onClick={() => setStep(1)}>
            Weiter
          </Button>
        </div>
      )}
    </>
  );
}

function LayoutStep({
  layouts,
  selectedId,
  onSelect,
}: {
  layouts: Layout[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (layouts.length === 0) {
    return (
      <EmptyState
        title="Noch keine eigene Anlage"
        action={
          <a className="btn btn--primary btn--normal" href={hrefFor({ name: 'layouts' })}>
            Zu den Anlagen
          </a>
        }
      >
        Lege eine Anlage an oder kopiere eine Beispielanlage, lege Standorte und Stellplätze fest
        und gib sie frei.
      </EmptyState>
    );
  }
  return (
    <div className="choice-grid">
      {layouts.map((layout) => {
        const state = layoutState(layout);
        const system = findTrackSystem(layout.trackSystemId);
        const capacity = system
          ? setupCapacity(layout, system, Infinity, Infinity, Infinity)
          : null;
        const selected = layout.id === selectedId;
        return (
          <button
            key={layout.id}
            type="button"
            className={`choice-card${selected ? ' is-selected' : ''}${state.ok ? '' : ' choice-card--disabled'}`}
            aria-pressed={selected}
            disabled={!state.ok}
            onClick={() => onSelect(layout.id)}
          >
            <span className="choice-card__title">{layout.name}</span>
            <span className="choice-card__text">
              {layout.locations.length} Standorte
              {capacity &&
                ` · ${capacity.wagonSlots} Wagen- und ${capacity.locomotiveSlots} Lokstellplätze`}
            </span>
            <span className="choice-card__badges">
              {state.ok ? (
                <Badge kind="positive" icon="check">
                  Freigegeben
                </Badge>
              ) : (
                <Badge kind="neutral">{state.reason}</Badge>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function VehiclePicker({
  vehicles,
  selected,
  onToggle,
  dense,
}: {
  vehicles: readonly SessionVehicle[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  dense?: boolean;
}) {
  return (
    <div className={`vehicle-pick-grid${dense ? ' vehicle-pick-grid--dense' : ''}`}>
      {vehicles.map((vehicle) => (
        <label key={vehicle.id} className="vehicle-pick">
          <input
            type="checkbox"
            checked={selected.has(vehicle.id)}
            onChange={() => onToggle(vehicle.id)}
          />
          <VehicleImage image={vehicle.image} alt="" />
          <span>
            <strong>{vehicle.name}</strong> <span className="muted small">{vehicle.number}</span>
          </span>
          <span className="small">
            {[vehicle.axles ? `${vehicle.axles} Achsen` : null, `${vehicle.lengthMm} mm`]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </label>
      ))}
    </div>
  );
}
