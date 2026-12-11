import { useMemo, useState } from 'react';
import { defaultSessionSettings, useDemo } from '../app/DemoContext';
import { navigate } from '../app/navigation';
import { PageHeader } from '../components/AppShell';
import { LocomotiveWithTrait, TrackStrip } from '../components/game';
import {
  AssetImage,
  Badge,
  Button,
  DemoTag,
  Field,
  Icon,
  Notice,
  Panel,
  Segmented,
  Stepper,
  Toggle,
} from '../components/ui';
import { modes } from '../data/modes';
import { demoLayout, eventDefinitions, timesaverLayout } from '../data/repository';
import { createRandom, generateDemoSetup, type DemoSetup } from '../mocks/simulation';
import type { EndCondition, SessionSettings } from '../model/types';

const steps = ['Anlage', 'Modus & Regeln', 'Fahrzeuge', 'Aufstellung', 'Bestätigen'] as const;

function StepIndicator({
  current,
  onSelect,
}: {
  current: number;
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
            disabled={index > current}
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

export function SessionNewPage() {
  const { locomotives, wagons, startSession, session, notify, updateLocomotive, updateWagon } =
    useDemo();
  const [step, setStep] = useState(0);
  const [settings, setSettings] = useState<SessionSettings>(defaultSessionSettings);
  const [setup, setSetup] = useState<DemoSetup | null>(null);
  const [confirmations, setConfirmations] = useState({ wagons: false, locomotives: false });
  const [seed, setSeed] = useState(() => Date.now());

  const patch = (value: Partial<SessionSettings>) =>
    setSettings((current) => ({ ...current, ...value }));
  const mode = modes.find((m) => m.id === settings.mode);
  const availableWagons = wagons.filter((w) => w.available);
  const availableLocomotives = locomotives.filter((l) => l.available);
  const twoAxle = availableWagons.filter((w) => w.axles === 2).length;

  const roll = () => {
    const next = seed + 1;
    setSeed(next);
    setSetup(
      generateDemoSetup({
        locomotives,
        wagons,
        locations: demoLayout.locations,
        locomotiveCount: settings.locomotiveCount,
        random: createRandom(next),
      }),
    );
    setConfirmations({ wagons: false, locomotives: false });
  };

  const placedCount = useMemo(
    () => (setup ? Object.values(setup.occupancy).reduce((sum, list) => sum + list.length, 0) : 0),
    [setup],
  );

  const finish = () => {
    if (!setup) return;
    startSession(settings, setup);
    notify('Betriebstag gestartet (Demo). Drei Auftragsangebote stehen bereit.');
    navigate('orders');
  };

  return (
    <>
      <PageHeader
        kicker="Spielvorbereitung"
        title="Neuer Betriebstag"
        description="Anlage wählen, Regeln festlegen, Fahrzeuge bereitstellen und die zufällige Aufstellung real übernehmen."
      />
      {session && step === 0 && (
        <Notice tone="warning" title="Es läuft bereits ein Betriebstag">
          Ein neuer Betriebstag ersetzt den laufenden erst nach der abschließenden Bestätigung. In
          der fertigen App wird der alte Stand vorher gesichert.
        </Notice>
      )}
      <StepIndicator current={step} onSelect={setStep} />

      {step === 0 && (
        <div className="choice-grid">
          <button type="button" className="choice-card is-selected" aria-pressed="true">
            <span className="choice-card__title">{demoLayout.name}</span>
            <span className="choice-card__text">
              {demoLayout.locations.length} Standorte ·{' '}
              {demoLayout.locations.reduce((s, l) => s + l.capacityHint, 0)} Wagenstellplätze
            </span>
            <span className="choice-card__badges">
              <Badge kind="positive" icon="check">
                Für Demo spielbereit
              </Badge>
              <DemoTag>Beispieldaten, fiktiv</DemoTag>
            </span>
          </button>
          <div className="choice-card choice-card--disabled" aria-disabled="true">
            <span className="choice-card__title">{timesaverLayout.name}</span>
            <span className="choice-card__text">
              {timesaverLayout.pieces.length} Gleiselemente · {timesaverLayout.boardMm.width} ×{' '}
              {timesaverLayout.boardMm.height} mm
            </span>
            <span className="choice-card__badges">
              <Badge kind="negative" icon="negative">
                Topologie nicht freigegeben
              </Badge>
            </span>
            <span className="small muted">
              Standorte, Kapazitäten und Lokstellplätze fehlen noch; Solverfreigabe erst nach
              Prüfung in Phase 1.
            </span>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="stack">
          <Panel title="Spielmodus">
            <div className="choice-grid choice-grid--small">
              {modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`choice-card${settings.mode === m.id ? ' is-selected' : ''}`}
                  aria-pressed={settings.mode === m.id}
                  onClick={() =>
                    patch({
                      mode: m.id,
                      players: m.multiPlayer
                        ? settings.players.length > 1
                          ? settings.players
                          : ['Spieler 1', 'Spieler 2']
                        : [settings.players[0] ?? 'Spieler 1'],
                    })
                  }
                >
                  <span className="choice-card__title">
                    <Icon name={m.icon} size={18} /> {m.name}
                  </span>
                  <span className="choice-card__text">{m.description}</span>
                </button>
              ))}
            </div>
            {mode?.multiPlayer && (
              <div className="players">
                <h3>Spieler</h3>
                {settings.players.map((player, index) => (
                  <Field key={index} label={`Spieler ${index + 1}`}>
                    {(id) => (
                      <input
                        id={id}
                        className="input"
                        value={player}
                        maxLength={30}
                        onChange={(event) =>
                          patch({
                            players: settings.players.map((p, i) =>
                              i === index ? event.target.value : p,
                            ),
                          })
                        }
                      />
                    )}
                  </Field>
                ))}
                <Button
                  size="small"
                  icon="users"
                  onClick={() =>
                    patch({
                      players: [...settings.players, `Spieler ${settings.players.length + 1}`],
                    })
                  }
                  disabled={settings.players.length >= 6}
                >
                  Spieler hinzufügen
                </Button>
              </div>
            )}
          </Panel>

          <Panel title="Spielende">
            <Segmented<EndCondition>
              label="Spielende"
              value={settings.endCondition}
              onChange={(endCondition) => patch({ endCondition })}
              options={[
                { value: 'free', label: 'Frei' },
                { value: 'orderCount', label: 'Nach Aufträgen' },
                { value: 'duration', label: 'Nach Dauer' },
              ]}
            />
            {settings.endCondition === 'orderCount' && (
              <div className="inline-field">
                <span>Anzahl Aufträge</span>
                <Stepper
                  label="Anzahl Aufträge"
                  value={settings.endOrderCount}
                  min={1}
                  max={50}
                  onChange={(endOrderCount) => patch({ endOrderCount })}
                />
              </div>
            )}
            {settings.endCondition === 'duration' && (
              <div className="inline-field">
                <span>Dauer in Minuten</span>
                <Stepper
                  label="Dauer"
                  value={settings.endDurationMinutes}
                  min={15}
                  max={480}
                  onChange={(endDurationMinutes) => patch({ endDurationMinutes })}
                />
              </div>
            )}
            <p className="small muted">
              Die Dauer ist eine Endebedingung, keine Bewertung. Ein laufender Auftrag wird
              abgeschlossen oder ausdrücklich abgebrochen.
            </p>
          </Panel>

          <Panel title="Ereignisse & Betriebsbedingungen">
            <Toggle
              label="Ereignisse aktivieren"
              description="Optional, standardmäßig aus. Nie während eines unbestätigten Auftrags."
              checked={settings.eventsEnabled}
              onChange={(eventsEnabled) =>
                patch({
                  eventsEnabled,
                  enabledEvents: eventsEnabled ? eventDefinitions.map((e) => e.id) : [],
                })
              }
            />
            {settings.eventsEnabled && (
              <div className="chip-list">
                {eventDefinitions.map((event) => {
                  const active = settings.enabledEvents.includes(event.id);
                  return (
                    <button
                      key={event.id}
                      type="button"
                      className={`chip${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() =>
                        patch({
                          enabledEvents: active
                            ? settings.enabledEvents.filter((id) => id !== event.id)
                            : [...settings.enabledEvents, event.id],
                        })
                      }
                    >
                      {active && <Icon name="check" size={14} />} {event.name}
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      )}

      {step === 2 && (
        <div className="stack">
          <Panel
            title="Lokomotiven"
            actions={
              <Stepper
                label="Anzahl Loks"
                value={settings.locomotiveCount}
                min={1}
                max={Math.min(5, availableLocomotives.length)}
                onChange={(locomotiveCount) => patch({ locomotiveCount })}
              />
            }
          >
            <p className="small muted">
              Standard: drei unterschiedliche Loks mit je einer zufälligen Eigenschaft für den
              ganzen Betriebstag. Nicht verfügbare Loks werden nicht gezogen.
            </p>
            <div className="vehicle-pick-grid">
              {locomotives.map((locomotive) => (
                <label
                  key={locomotive.id}
                  className={`vehicle-pick${locomotive.available ? '' : ' is-off'}`}
                >
                  <input
                    type="checkbox"
                    checked={locomotive.available}
                    onChange={(event) =>
                      updateLocomotive(locomotive.id, { available: event.target.checked })
                    }
                  />
                  <AssetImage path={locomotive.image} alt="" />
                  <span>
                    {locomotive.name} <span className="muted small">{locomotive.operator}</span>
                  </span>
                </label>
              ))}
            </div>
          </Panel>
          <Panel title="Wagenbestand">
            <div className="inline-field">
              <span>
                Gewichtung 2-Achser : 4-Achser <DemoTag>Entwurf</DemoTag>
              </span>
              <span className="range-field">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={settings.axleRatio}
                  onChange={(event) => patch({ axleRatio: Number(event.target.value) })}
                  aria-label="Anteil Zweiachser in Prozent"
                />
                <output>
                  {settings.axleRatio} : {100 - settings.axleRatio}
                </output>
              </span>
            </div>
            <p className="small muted">
              {availableWagons.length} Wagen verfügbar, davon {twoAxle} Zweiachser. Fehlt eine
              Kategorie, wird mit der anderen aufgefüllt. Antippen schaltet die Verfügbarkeit um.
            </p>
            <div className="vehicle-pick-grid vehicle-pick-grid--dense">
              {wagons.map((wagon) => (
                <label key={wagon.id} className={`vehicle-pick${wagon.available ? '' : ' is-off'}`}>
                  <input
                    type="checkbox"
                    checked={wagon.available}
                    onChange={(event) => updateWagon(wagon.id, { available: event.target.checked })}
                  />
                  <AssetImage path={wagon.image} alt="" />
                  <span className="small">
                    {wagon.name} {wagon.number} · {wagon.axles}-achsig
                  </span>
                </label>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {step === 3 && (
        <div className="stack">
          <Panel
            title="Zufällige Aufstellung"
            actions={
              <Button variant={setup ? 'secondary' : 'primary'} icon="undo" onClick={roll}>
                {setup ? 'Neu würfeln' : 'Würfeln und aufstellen'}
              </Button>
            }
          >
            {!setup ? (
              <p>
                Gewürfelt wird <strong>7 + W10</strong> (8–17 Wagen). Danach werden Loks,
                Eigenschaften und Wagenpositionen zufällig bestimmt. <DemoTag>simuliert</DemoTag>
              </p>
            ) : (
              <>
                <div className="die-result">
                  <span className="die" aria-label={`Würfel zeigt ${setup.dieRoll}`}>
                    {setup.dieRoll === 10 ? '0' : setup.dieRoll}
                  </span>
                  <span>
                    7 + {setup.dieRoll} = <strong>{7 + setup.dieRoll} Wagen</strong>
                    {setup.dieRoll === 10 && (
                      <span className="small muted"> (die 0 zählt als 10)</span>
                    )}
                  </span>
                </div>
                {setup.notice && <Notice tone="warning">{setup.notice}</Notice>}
                <h3>Loks und Eigenschaften</h3>
                <div className="loco-row">
                  {setup.locomotives.map((entry) => (
                    <LocomotiveWithTrait key={entry.locomotiveId} entry={entry} />
                  ))}
                </div>
              </>
            )}
          </Panel>
          {setup && (
            <Panel
              title={`Wagenaufstellung · ${placedCount} Wagen`}
              actions={<DemoTag>Keine Längenprüfung</DemoTag>}
            >
              <div className="track-list">
                {demoLayout.locations.map((location) => (
                  <TrackStrip
                    key={location.id}
                    location={location}
                    wagonIds={setup.occupancy[location.id] ?? []}
                    compact
                  />
                ))}
              </div>
            </Panel>
          )}
        </div>
      )}

      {step === 4 && setup && (
        <Panel framed title="Aufstellung real übernehmen">
          <p>
            Stelle die Fahrzeuge wie angezeigt auf deiner Anlage auf. Die Aufstellung wird erst nach
            deiner Bestätigung verbindlich.
          </p>
          <Toggle
            label={`${placedCount} Wagen stehen wie angezeigt`}
            checked={confirmations.wagons}
            onChange={(value) => setConfirmations((c) => ({ ...c, wagons: value }))}
          />
          <Toggle
            label={`${setup.locomotives.length} Loks stehen auf ihren Stellplätzen`}
            checked={confirmations.locomotives}
            onChange={(value) => setConfirmations((c) => ({ ...c, locomotives: value }))}
          />
          <Notice>
            Modus <strong>{mode?.name}</strong>
            {mode?.multiPlayer && ` mit ${settings.players.join(', ')}`} · Spielende{' '}
            {settings.endCondition === 'free'
              ? 'frei'
              : settings.endCondition === 'orderCount'
                ? `nach ${settings.endOrderCount} Aufträgen`
                : `nach ${settings.endDurationMinutes} Minuten`}{' '}
            · Ereignisse{' '}
            {settings.eventsEnabled ? `aktiv (${settings.enabledEvents.length})` : 'aus'}
          </Notice>
        </Panel>
      )}
      {step === 4 && !setup && (
        <Notice tone="warning">Bitte zuerst im Schritt „Aufstellung“ würfeln.</Notice>
      )}

      <div className="wizard-nav">
        <Button onClick={() => (step === 0 ? navigate('home') : setStep(step - 1))}>
          {step === 0 ? 'Abbrechen' : 'Zurück'}
        </Button>
        {step < steps.length - 1 ? (
          <Button
            variant="primary"
            onClick={() => setStep(step + 1)}
            disabled={step === 3 && !setup}
          >
            Weiter
          </Button>
        ) : (
          <Button
            variant="primary"
            icon="check"
            onClick={finish}
            disabled={!setup || !confirmations.wagons || !confirmations.locomotives}
          >
            Aufstellung bestätigen und starten
          </Button>
        )}
      </div>
    </>
  );
}
