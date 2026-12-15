// Spielvorbereitung (Aufstellung, Bereich „Optionen“): Modus, Spieler, Spielende und optionale
// Betriebsbedingungen mit Ereignissen.
import {
  defaultEventSettings,
  eventKinds,
  eventLabels,
  type EventKind,
  type EventSettings,
} from '../../domain/session/events';
import { gameModeLabels, type EndCondition, type GameMode } from '../../domain/session/gameState';
import { Segmented, Stepper, Toggle } from '../../ui/components';

export interface PlayModeValue {
  mode: Exclude<GameMode, 'scenario'>;
  end: EndCondition;
  players: string[];
  events: EventSettings;
}

export const defaultPlayMode: PlayModeValue = {
  mode: 'solo',
  end: { kind: 'free' },
  players: ['', ''],
  events: defaultEventSettings,
};

/** Spielernamen für den Betriebstag; leere Namen werden zu „Spieler n“. */
export function playerNames(value: PlayModeValue): string[] | undefined {
  if (value.mode !== 'alternating' && value.mode !== 'cooperative') return undefined;
  return value.players.map((name, index) => name.trim() || `Spieler ${index + 1}`);
}

/** Gruppen „Spielmodus und Spielende“ und „Ereignisse“ für die Optionen der Aufstellung. */
export function PlayModeOptions({
  value,
  onChange,
}: {
  value: PlayModeValue;
  onChange: (value: PlayModeValue) => void;
}) {
  const set = (patch: Partial<PlayModeValue>) => onChange({ ...value, ...patch });
  const setEvents = (patch: Partial<EventSettings>) =>
    set({ events: { ...value.events, ...patch } });
  const multi = value.mode === 'alternating' || value.mode === 'cooperative';
  const end = value.end;
  const events = value.events;
  return (
    <>
      <div className="setup-options__group">
        <h3 className="section-title">Spielmodus und Spielende</h3>
        <div className="filter-bar">
          <Segmented<PlayModeValue['mode']>
            label="Spielmodus"
            value={value.mode}
            onChange={(mode) => set({ mode })}
            options={(['solo', 'alternating', 'cooperative', 'free'] as const).map((mode) => ({
              value: mode,
              label: gameModeLabels[mode],
            }))}
          />
          <Segmented<EndCondition['kind']>
            label="Spielende"
            value={end.kind}
            onChange={(kind) =>
              set({
                end:
                  kind === 'orders'
                    ? { kind, count: 5 }
                    : kind === 'duration'
                      ? { kind, minutes: 60 }
                      : { kind },
              })
            }
            options={[
              { value: 'free', label: 'Frei' },
              { value: 'orders', label: 'Nach Aufträgen' },
              { value: 'duration', label: 'Nach Dauer' },
            ]}
          />
          {end.kind === 'orders' && (
            <div className="inline-field">
              <span>Aufträge</span>
              <Stepper
                label="Zahl der Aufträge bis Spielende"
                value={end.count}
                min={1}
                max={50}
                onChange={(count) => set({ end: { kind: 'orders', count } })}
              />
            </div>
          )}
          {end.kind === 'duration' && (
            <div className="inline-field">
              <span>Minuten</span>
              <Stepper
                label="Spieldauer in Viertelstunden"
                value={end.minutes / 15}
                min={1}
                max={32}
                onChange={(quarters) => set({ end: { kind: 'duration', minutes: quarters * 15 } })}
              />
              <span>{end.minutes} min</span>
            </div>
          )}
        </div>
        <p className="small muted">
          {value.mode === 'free'
            ? 'Freier Betrieb: keine Pflichtaufträge; der Anlagenzustand wird selbst gepflegt. Aufträge lassen sich optional ziehen.'
            : value.mode === 'alternating'
              ? 'Abwechselnd: ein gemeinsamer Anlagenzustand; nach jedem erledigten Auftrag ist der nächste Spieler am Zug (Entwurf).'
              : value.mode === 'cooperative'
                ? 'Kooperativ: Aufträge und Loks werden gemeinsam gewählt, rangiert wird zusammen.'
                : 'Solo: Aufträge werden nacheinander aus geprüften Angeboten gewählt.'}{' '}
          Die Dauer ist eine Spielendebedingung, keine Wertung.
        </p>

        {multi && (
          <fieldset className="player-list">
            <legend>Spieler (Namen optional)</legend>
            <div className="inline-field">
              <span>Anzahl</span>
              <Stepper
                label="Zahl der Spieler"
                value={value.players.length}
                min={2}
                max={6}
                onChange={(count) =>
                  set({
                    players: Array.from({ length: count }, (_, i) => value.players[i] ?? ''),
                  })
                }
              />
            </div>
            {value.players.map((name, index) => (
              <label key={index} className="select-inline">
                <span>Spieler {index + 1}</span>
                <input
                  className="input"
                  value={name}
                  maxLength={40}
                  placeholder={`Spieler ${index + 1}`}
                  onChange={(event) =>
                    set({
                      players: value.players.map((old, i) =>
                        i === index ? event.target.value : old,
                      ),
                    })
                  }
                />
              </label>
            ))}
          </fieldset>
        )}
      </div>

      <div className="setup-options__group">
        <h3 className="section-title">Ereignisse</h3>
        <Toggle
          label="Betriebsbedingungen und Ereignisse"
          description="Optional: Lok- und Wagenwechsel, Ankunft, Abholung, Nachtschicht, Sound, Dampf, Vorbildbetrieb. Ereignisse wirken erst nach Bestätigung; nicht anwendbare werden übersprungen."
          checked={events.enabled}
          onChange={(enabled) => setEvents({ enabled })}
        />
        {events.enabled && (
          <div className="stack">
            <div className="setup-range">
              <label className="setup-range__label" htmlFor="setup-event-chance">
                Wahrscheinlichkeit: <strong>{events.chance} %</strong>
              </label>
              <input
                id="setup-event-chance"
                className="setup-range__input"
                type="range"
                min={0}
                max={100}
                step={5}
                value={events.chance}
                aria-valuetext={`${events.chance} Prozent`}
                onChange={(event) => setEvents({ chance: Number(event.target.value) })}
              />
              <span className="small muted">0–100 %</span>
            </div>
            <Toggle
              label="Zu Beginn des Betriebstags"
              checked={events.atStart}
              onChange={(atStart) => setEvents({ atStart })}
            />
            <Toggle
              label="Nach jedem erledigten Auftrag"
              checked={events.afterOrders}
              onChange={(afterOrders) => setEvents({ afterOrders })}
            />
            <div className="inline-field">
              <span>Bedingungen gelten</span>
              <Stepper
                label="Dauer atmosphärischer Bedingungen in Aufträgen"
                value={events.durationOrders}
                min={1}
                max={10}
                onChange={(durationOrders) => setEvents({ durationOrders })}
              />
              <span>Aufträge</span>
            </div>
            <fieldset className="event-kinds">
              <legend>Ereignisarten</legend>
              {eventKinds.map((kind) => (
                <label key={kind} className="event-kinds__item">
                  <input
                    type="checkbox"
                    checked={events.kinds.includes(kind)}
                    onChange={(event) =>
                      setEvents({
                        kinds: event.target.checked
                          ? [...events.kinds, kind]
                          : events.kinds.filter((k: EventKind) => k !== kind),
                      })
                    }
                  />
                  {eventLabels[kind]}
                </label>
              ))}
            </fieldset>
            <p className="small muted">
              {events.atStart || events.afterOrders
                ? `Zu jedem gewählten Zeitpunkt tritt mit ${events.chance} % Wahrscheinlichkeit ein Ereignis ein. Während eines offenen Auftrags gibt es keine Ereignisse.`
                : 'Ohne Auslösezeitpunkt treten Ereignisse nur auf, wenn sie im Betriebstag von Hand gezogen werden.'}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
