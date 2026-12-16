// Aufstellungsbildschirm (Änderung „Aufstellen“, docs/Aufstellung.md). Lädt immer den bekannten
// Zustand der Anlage; ändern und neu erzeugen ist möglich, aber nicht nötig. Der Bildschirm sieht
// beim Laden und beim Ändern gleich aus. Bereiche (aufklappbar): 1. Optionen (inklusive
// Spielmodus, Spielende und Ereignisse), 2. Verfügbare Fahrzeuge, 3. Aufstellplan.
import { useState, type ReactNode } from 'react';
import { loadTraitFrequencies } from '../../../app/eventFrequencies';
import { navigate } from '../../../app/navigation';
import { notify, notifyError } from '../../../app/toasts';
import type { Vehicle } from '../../../domain/fleet/vehicle';
import { createRng, newSeed } from '../../../domain/random';
import type { SessionTrait, SessionVehicle } from '../../../domain/session/session';
import { sessionVehicleOf } from '../../../domain/session/snapshot';
import { placementHints } from '../../../domain/session/setupCheck';
import type { LayoutState } from '../../../domain/setup/layoutState';
import {
  clearGrid,
  defaultSetupOptions,
  drawTraits,
  effectiveLocomotiveTarget,
  effectiveWagonTarget,
  fillGrid,
  gridFromPlacements,
  maxVehicleLength,
  moveSlot,
  placedIds,
  placementsFromGrid,
  setSlot,
  targetRange,
  trappedLocoHints,
  traitPool,
  type SetupGrid,
  type SetupOptions,
} from '../../../domain/setup/positions';
import type { TrackSystem } from '../../../domain/track/catalog';
import type { Layout } from '../../../domain/track/layout';
import { plural } from '../../../domain/text';
import type { Difficulty } from '../../../domain/shunting/order';

const difficultyOrder: readonly Difficulty[] = ['easy', 'medium', 'hard'];
const difficultyToggleLabels: Record<Difficulty, string> = {
  easy: 'Leichte Aufträge',
  medium: 'Mittlere Aufträge',
  hard: 'Schwere Aufträge',
};
import { layoutStateRepository, sessionRepository } from '../../../storage/instance';
import { locationImageUrl } from '../../../ui/assets';
import { Button, Dialog, Icon, Notice, Stepper, Toggle } from '../../../ui/components';
import { VehicleImage } from '../../../ui/VehicleImage';
import {
  defaultPlayMode,
  PlayModeOptions,
  playerNames,
  type PlayModeValue,
} from '../PlayModePanel';
import { SetupPlan, SetupSlotList, type SlotRef } from './SetupPlan';

function Section({
  number,
  title,
  summary,
  children,
}: {
  number: number;
  title: string;
  summary?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="setup-section panel" open>
      <summary className="setup-section__summary">
        <h2 className="panel__title">
          {number}. {title}
        </h2>
        {summary && <span className="setup-section__info small muted">{summary}</span>}
      </summary>
      <div className="setup-section__body">{children}</div>
    </details>
  );
}

/** Kachel mit Bild und Namen; Klick graut aus bzw. nimmt das zurück. */
function ToggleTile({
  image,
  name,
  meta,
  active,
  onToggle,
}: {
  image: ReactNode;
  name: string;
  meta?: string;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`setup-tile${active ? '' : ' is-off'}`}
      aria-pressed={active}
      onClick={onToggle}
    >
      <span className="setup-tile__image">{image}</span>
      <span className="setup-tile__name">{name}</span>
      {meta && <span className="setup-tile__meta small">{meta}</span>}
    </button>
  );
}

function toggled(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((entry) => entry !== id) : [...list, id];
}

export interface SetupScreenProps {
  layout: Layout;
  system: TrackSystem;
  /** Verfügbare, vermessene Fahrzeuge. */
  vehicles: readonly SessionVehicle[];
  /** Alle Fahrzeuge des Fuhrparks (Namen für Hinweise). */
  fleet: readonly Vehicle[];
  traits: readonly SessionTrait[];
  state: LayoutState | undefined;
  hasDraft: boolean;
  onBack: () => void;
}

function initialGrid(props: SetupScreenProps, maxLengthMm: number) {
  const eligible = new Set(props.vehicles.map((vehicle) => vehicle.id));
  const placements = props.state?.placements ?? [];
  const kept = placements.filter((placement) => eligible.has(placement.vehicleId));
  const removed = placements
    .filter((placement) => !eligible.has(placement.vehicleId))
    .map(
      (placement) =>
        props.fleet.find((vehicle) => vehicle.id === placement.vehicleId)?.name ??
        'unbekanntes Fahrzeug',
    );
  const { grid, dropped } = gridFromPlacements(props.layout, props.system, kept, maxLengthMm);
  return { grid, removed: [...removed, ...dropped.map(() => 'Fahrzeug auf entferntem Standort')] };
}

function initialOptions(props: SetupScreenProps): SetupOptions {
  const saved = props.state?.options ?? defaultSetupOptions;
  const locationIds = new Set(props.layout.locations.map((location) => location.id));
  const vehicleIds = new Set(props.vehicles.map((vehicle) => vehicle.id));
  return {
    ...defaultSetupOptions,
    ...saved,
    disabledLocationIds: saved.disabledLocationIds.filter((id) => locationIds.has(id)),
    disabledVehicleIds: saved.disabledVehicleIds.filter((id) => vehicleIds.has(id)),
  };
}

export function SetupScreen(props: SetupScreenProps) {
  const { layout, system, vehicles, traits, state } = props;
  const maxLengthMm = maxVehicleLength(vehicles);
  const [initial] = useState(() => initialGrid(props, maxLengthMm));
  const [grid, setGrid] = useState<SetupGrid>(initial.grid);
  const [options, setOptions] = useState<SetupOptions>(() => initialOptions(props));
  const [playMode, setPlayMode] = useState<PlayModeValue>(defaultPlayMode);
  const [picking, setPicking] = useState<SlotRef | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const [busy, setBusy] = useState(false);

  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const locomotives = vehicles.filter((vehicle) => vehicle.kind === 'locomotive');
  const wagons = vehicles.filter((vehicle) => vehicle.kind === 'wagon');
  const active = (vehicle: SessionVehicle) => !options.disabledVehicleIds.includes(vehicle.id);
  const range = targetRange(
    grid,
    options,
    wagons.filter(active).length,
    locomotives.filter(active).length,
  );
  const wagonTarget = effectiveWagonTarget(options, range);
  const locomotiveTarget = effectiveLocomotiveTarget(options, range);
  const placed = placedIds(grid);
  const placedLocos = locomotives.filter((vehicle) => placed.has(vehicle.id));
  const placedWagons = wagons.filter((vehicle) => placed.has(vehicle.id));
  const placements = placementsFromGrid(grid, vehicles, maxLengthMm);
  const hints = [
    ...placementHints(layout, vehicles, placements),
    ...trappedLocoHints(grid, vehicles),
  ];
  const setOption = (patch: Partial<SetupOptions>) => setOptions({ ...options, ...patch });
  const [traitFrequencies] = useState(loadTraitFrequencies);
  const pool = traitPool(traits, options, traitFrequencies);
  // Verfügbar, aber ohne gemessene Länge: kann nicht aufgestellt werden.
  const unmeasured = props.fleet
    .filter((vehicle) => vehicle.available && !sessionVehicleOf(vehicle).eligible)
    .map((vehicle) => vehicle.name);

  const fill = () => {
    const result = fillGrid(createRng(newSeed()), grid, vehicles, options, {
      locomotives: locomotiveTarget,
      wagons: wagonTarget,
    });
    const added = result.addedLocomotives + result.addedWagons;
    if (added > 0) setGrid(result.grid);
    const missing = [
      result.missingLocomotives > 0 ? plural(result.missingLocomotives, 'Lok', 'Loks') : null,
      result.missingWagons > 0 ? plural(result.missingWagons, 'Wagen', 'Wagen') : null,
    ].filter(Boolean);
    if (missing.length > 0) {
      notify(`Kein passender freier Platz oder kein Fahrzeug mehr für ${missing.join(' und ')}.`);
    }
  };

  const save = async () => {
    setConfirmSave(false);
    setBusy(true);
    try {
      await layoutStateRepository.saveManual(
        layout.id,
        placements,
        options,
        state?.revision ?? null,
      );
      notify('Zustand der Anlage gespeichert.');
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    // Eigenschaften werden erst beim Start verlost (Reihenfolge wie im Plan).
    const locoIds = grid.flatMap((location) =>
      location.slots.filter((id): id is string => !!id && byId.get(id)?.kind === 'locomotive'),
    );
    const seed = newSeed();
    const drawn = drawTraits(createRng(seed), locoIds, traits, options, traitFrequencies);
    setBusy(true);
    try {
      const players = playerNames(playMode);
      await sessionRepository.saveDraft({
        layoutId: layout.id,
        system,
        vehicles,
        traits,
        settings: {
          locomotiveCount: placedLocos.length,
          wagonCount: placedWagons.length,
          dieRoll: null,
          endCondition: playMode.end,
          offerCount: options.offerCount,
          offerDifficulties: options.offerDifficulties,
          traitChance: options.bonusTraits || options.malusTraits ? options.traitChance : 0,
          bonusTraits: options.bonusTraits,
          malusTraits: options.malusTraits,
          ...(playMode.events.enabled ? { events: playMode.events } : {}),
        },
        setup: { seed, locomotives: drawn, placements, compactedLocationIds: [] },
        mode: playMode.mode,
        ...(players ? { players } : {}),
        closedLocationIds: options.disabledLocationIds,
      });
      await layoutStateRepository.saveOptions(layout.id, options);
      navigate({ name: 'session' });
    } catch (error) {
      notifyError(error);
      setBusy(false);
    }
  };

  const pickable = (kind: SessionVehicle['kind']) =>
    vehicles.filter(
      (vehicle) => vehicle.kind === kind && active(vehicle) && !placed.has(vehicle.id),
    );
  // Abgewählte Standorte sind im Betriebstag quasi nicht vorhanden und müssen leer sein.
  const occupiedClosed = grid
    .filter(
      (location) =>
        options.disabledLocationIds.includes(location.locationId) && location.slots.some(Boolean),
    )
    .map((location) => location.name);
  const hasVehicles = placedLocos.length > 0 && placedWagons.length > 0;
  const canStart = hasVehicles && occupiedClosed.length === 0;

  return (
    <div className="stack setup-screen">
      {props.hasDraft && (
        <Notice tone="warning">
          Ein noch nicht bestätigter Betriebstag wird beim Starten ersetzt.
        </Notice>
      )}
      {initial.removed.length > 0 && (
        <Notice tone="warning" title="Nicht mehr verfügbar">
          {initial.removed.join(', ')} {initial.removed.length === 1 ? 'stand' : 'standen'} im
          gespeicherten Zustand, ist aber nicht mehr verfügbar oder nicht vermessen und wurde aus
          dem Plan genommen. Bitte real prüfen.
        </Notice>
      )}

      <Section number={1} title="Optionen">
        <div className="stack">
          <div className="setup-options__group">
            <h3 className="section-title">Lokeigenschaften</h3>
            <Toggle
              label="Bonus-Eigenschaften (positiv)"
              checked={options.bonusTraits}
              onChange={(bonusTraits) => setOption({ bonusTraits })}
            />
            <Toggle
              label="Malus-Eigenschaften (negativ)"
              checked={options.malusTraits}
              onChange={(malusTraits) => setOption({ malusTraits })}
            />
            {(options.bonusTraits || options.malusTraits) && (
              <div className="setup-range">
                <label className="setup-range__label" htmlFor="setup-trait-chance">
                  Loks mit Eigenschaft: <strong>{options.traitChance} %</strong>
                </label>
                <input
                  id="setup-trait-chance"
                  className="setup-range__input"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={options.traitChance}
                  aria-valuetext={`${options.traitChance} Prozent`}
                  onChange={(event) => setOption({ traitChance: Number(event.target.value) })}
                />
                <span className="small muted">0–100 %</span>
              </div>
            )}
            <p className="small muted">
              {options.bonusTraits || options.malusTraits
                ? `Beim Start erhält jede aufgestellte Lok mit ${options.traitChance} % Wahrscheinlichkeit eine von ${pool.length} Eigenschaften (keine doppelt; Auswahl und Häufigkeit unter Einstellungen).`
                : 'Die Loks fahren ohne Eigenschaften.'}
            </p>
          </div>

          <div className="setup-options__group">
            <h3 className="section-title">Auftragsangebote</h3>
            <div className="inline-field">
              <span>Angebote je Auswahl</span>
              <Stepper
                label="Zahl der Auftragsangebote"
                value={options.offerCount}
                min={1}
                max={5}
                onChange={(offerCount) => setOption({ offerCount })}
              />
            </div>
            <div
              className="setup-difficulties"
              role="group"
              aria-label="Angebotene Schwierigkeiten"
            >
              {difficultyOrder.map((difficulty) => {
                const checked = options.offerDifficulties.includes(difficulty);
                const last = checked && options.offerDifficulties.length === 1;
                return (
                  <Toggle
                    key={difficulty}
                    label={difficultyToggleLabels[difficulty]}
                    checked={checked}
                    disabled={last}
                    onChange={(on) =>
                      setOption({
                        offerDifficulties: difficultyOrder.filter((entry) =>
                          entry === difficulty ? on : options.offerDifficulties.includes(entry),
                        ),
                      })
                    }
                  />
                );
              })}
            </div>
            <p className="small muted">
              Mindestens eine Schwierigkeit bleibt gewählt. Zahl und Schwierigkeiten gelten für den
              ganzen Betriebstag. Neue Angebote gibt es erst, wenn ein Auftrag erledigt, abgebrochen
              oder verworfen ist.
            </p>
          </div>

          <div className="setup-options__group">
            <h3 className="section-title">Schwierigkeitsgrad</h3>
            {range.wagonMax === 0 ? (
              <p className="small">
                Keine Wagenpositionen auf den gewählten Standorten oder keine verfügbaren Wagen.
              </p>
            ) : (
              <div className="setup-range">
                <label className="setup-range__label" htmlFor="setup-wagons">
                  Wagen: <strong>{wagonTarget}</strong>
                </label>
                <input
                  id="setup-wagons"
                  className="setup-range__input"
                  type="range"
                  min={range.wagonMin}
                  max={range.wagonMax}
                  value={wagonTarget}
                  aria-valuetext={plural(wagonTarget, 'Wagen', 'Wagen')}
                  onChange={(event) => setOption({ wagonTarget: Number(event.target.value) })}
                />
                <span className="small muted">
                  {range.wagonMin}–{range.wagonMax}
                </span>
                <Button
                  size="small"
                  icon="history"
                  onClick={() => {
                    const rng = createRng(newSeed());
                    const span = range.wagonMax - range.wagonMin + 1;
                    setOption({ wagonTarget: range.wagonMin + Math.floor(rng() * span) });
                  }}
                >
                  Zufällig
                </Button>
              </div>
            )}
            {range.locomotiveMax > 0 && (
              <div className="setup-range setup-range--small">
                <label className="setup-range__label" htmlFor="setup-locos">
                  Loks: <strong>{locomotiveTarget}</strong>
                </label>
                <input
                  id="setup-locos"
                  className="setup-range__input"
                  type="range"
                  min={1}
                  max={range.locomotiveMax}
                  value={locomotiveTarget}
                  aria-valuetext={plural(locomotiveTarget, 'Lok', 'Loks')}
                  onChange={(event) => setOption({ locomotiveTarget: Number(event.target.value) })}
                />
                <span className="small muted">1–{range.locomotiveMax}</span>
              </div>
            )}
            <p className="small muted">
              Höchstens 80 % der Wagenpositionen auf den gewählten Standorten. Positionen je
              Standort: Nutzlänge ÷ Positionslänge ({maxLengthMm} mm; Mittel aus längstem und
              zweitlängstem verfügbaren Fahrzeug).
            </p>
          </div>

          <div className="setup-options__group">
            <h3 className="section-title">Standorte</h3>
            <div className="setup-tiles">
              {grid.map((location) => (
                <ToggleTile
                  key={location.locationId}
                  name={location.name}
                  meta={`${plural(location.regularCount, 'Position', 'Positionen')}${
                    location.allowsLocomotives && !location.allowsWagons ? ' · Loks' : ''
                  }${!location.allowsLocomotives && location.allowsWagons ? ' · Wagen' : ''}`}
                  active={!options.disabledLocationIds.includes(location.locationId)}
                  onToggle={() =>
                    setOption({
                      disabledLocationIds: toggled(
                        options.disabledLocationIds,
                        location.locationId,
                      ),
                    })
                  }
                  image={
                    location.imageKey ? (
                      <img src={locationImageUrl(location.imageKey)} alt="" />
                    ) : (
                      <Icon name="location" size={32} />
                    )
                  }
                />
              ))}
            </div>
          </div>
          <PlayModeOptions value={playMode} onChange={setPlayMode} />
        </div>
      </Section>

      <Section
        number={2}
        title="Verfügbare Fahrzeuge"
        summary={`${plural(locomotives.filter(active).length, 'Lok', 'Loks')}, ${plural(wagons.filter(active).length, 'Wagen', 'Wagen')} gewählt`}
      >
        {unmeasured.length > 0 && (
          <Notice title="Nicht berücksichtigt">
            {unmeasured.join(', ')}: Länge nicht vermessen. Bitte im Fuhrpark eintragen.
          </Notice>
        )}
        {(
          [
            ['Loks', locomotives],
            ['Wagen', wagons],
          ] as const
        ).map(([heading, list]) => (
          <div key={heading} className="setup-options__group">
            <h3 className="section-title">{heading}</h3>
            {list.length === 0 ? (
              <p className="small">
                Keine verfügbaren, vermessenen {heading}. Im Fuhrpark „Verfügbar“ einschalten und
                die Länge eintragen.
              </p>
            ) : (
              <div className="setup-tiles setup-tiles--vehicles">
                {list.map((vehicle) => (
                  <ToggleTile
                    key={vehicle.id}
                    name={vehicle.name}
                    meta={`${vehicle.lengthMm} mm`}
                    active={active(vehicle)}
                    onToggle={() =>
                      setOption({
                        disabledVehicleIds: toggled(options.disabledVehicleIds, vehicle.id),
                      })
                    }
                    image={<VehicleImage image={vehicle.image} alt="" />}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </Section>

      <Section
        number={3}
        title="Aufstellplan"
        summary={`${plural(placedLocos.length, 'Lok', 'Loks')}, ${plural(placedWagons.length, 'Wagen', 'Wagen')} aufgestellt`}
      >
        <div className="button-row">
          <Button icon="undo" disabled={placed.size === 0} onClick={() => setGrid(clearGrid(grid))}>
            Alle Positionen leeren
          </Button>
          <Button variant="primary" icon="history" onClick={fill}>
            Zufällig ergänzen
          </Button>
          <span className="small muted">
            Ergänzt bis {plural(locomotiveTarget, 'Lok', 'Loks')} und{' '}
            {plural(wagonTarget, 'Wagen', 'Wagen')}, nimmt nichts weg.
          </span>
        </div>
        <SetupPlan
          content={layout}
          system={system}
          grid={grid}
          maxLengthMm={maxLengthMm}
          vehicles={byId}
          disabledLocationIds={options.disabledLocationIds}
          onAdd={setPicking}
          onRemove={(slot) => setGrid(setSlot(grid, slot.locationId, slot.index, null))}
          onMove={(from, to) => setGrid(moveSlot(grid, from, to))}
        />
        {hints.length > 0 && (
          <Notice title="Hinweis">
            <ul>
              {hints.map((hint) => (
                <li key={hint}>{hint}</li>
              ))}
            </ul>
          </Notice>
        )}
        <details className="setup-slots__details">
          <summary>Positionen als Liste</summary>
          <SetupSlotList
            grid={grid}
            vehicles={byId}
            disabledLocationIds={options.disabledLocationIds}
            onAdd={setPicking}
            onRemove={(slot) => setGrid(setSlot(grid, slot.locationId, slot.index, null))}
          />
        </details>
      </Section>

      <div className="button-row">
        <Button onClick={props.onBack}>Andere Anlage</Button>
        <Button icon="check" disabled={busy} onClick={() => setConfirmSave(true)}>
          Als aktuellen Zustand speichern
        </Button>
        <Button
          variant="primary"
          icon="play"
          disabled={busy || !canStart}
          onClick={() => void start()}
        >
          Betriebstag starten
        </Button>
      </div>
      {!hasVehicles && (
        <p className="small muted">Zum Starten mindestens eine Lok und einen Wagen aufstellen.</p>
      )}
      {occupiedClosed.length > 0 && (
        <Notice tone="warning" title="Abgewählte Standorte belegt">
          {occupiedClosed.join(', ')} {occupiedClosed.length === 1 ? 'ist' : 'sind'} abgewählt und
          im Betriebstag nicht vorhanden. Bitte dort die Fahrzeuge entfernen oder den Standort
          wieder auswählen.
        </Notice>
      )}

      <Dialog open={picking !== null} title="Fahrzeug auswählen" onClose={() => setPicking(null)}>
        {(['locomotive', 'wagon'] as const).map((kind) => {
          const list = pickable(kind);
          return (
            <div key={kind} className="setup-options__group">
              <h3 className="section-title">{kind === 'locomotive' ? 'Loks' : 'Wagen'}</h3>
              {list.length === 0 ? (
                <p className="small muted">Alle verfügbaren stehen bereits auf der Anlage.</p>
              ) : (
                <div className="setup-tiles setup-tiles--vehicles">
                  {list.map((vehicle) => (
                    <button
                      key={vehicle.id}
                      type="button"
                      className="setup-tile"
                      onClick={() => {
                        if (picking) {
                          setGrid(setSlot(grid, picking.locationId, picking.index, vehicle.id));
                        }
                        setPicking(null);
                      }}
                    >
                      <span className="setup-tile__image">
                        <VehicleImage image={vehicle.image} alt="" />
                      </span>
                      <span className="setup-tile__name">{vehicle.name}</span>
                      <span className="setup-tile__meta small">{`${vehicle.lengthMm} mm`}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </Dialog>

      <Dialog
        open={confirmSave}
        title="Zustand der Anlage speichern?"
        onClose={() => setConfirmSave(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmSave(false)}>
              Abbrechen
            </Button>
            <Button variant="primary" onClick={() => void save()}>
              Ja, steht so auf der Anlage
            </Button>
          </>
        }
      >
        <p>
          Steht die Anlage real so wie im Plan ({plural(placedLocos.length, 'Lok', 'Loks')},{' '}
          {plural(placedWagons.length, 'Wagen', 'Wagen')})? Der gespeicherte Zustand wird ersetzt
          und mit Dropbox abgeglichen.
        </p>
      </Dialog>
    </div>
  );
}
