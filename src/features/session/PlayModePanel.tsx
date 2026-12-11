// Spielvorbereitung: Modus, Spieler, Spielende und optionale Betriebsbedingungen.
import {
  defaultEventSettings,
  eventKinds,
  eventLabels,
  type EventKind,
  type EventSettings,
} from '../../domain/session/events';
import { gameModeLabels, type EndCondition, type GameMode } from '../../domain/session/gameState';
import { Panel, Segmented, Stepper, Toggle } from '../../ui/components';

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

export function PlayModePanel({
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
  const trigger = value.events.trigger;
  return (
    <Panel title="Modus und Spielende">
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
          ? 'Freier Betrieb: keine Pflichtaufträge; den Anlagenzustand pflegst du selbst. Aufträge lassen sich optional ziehen.'
          : value.mode === 'alternating'
            ? 'Abwechselnd: ein gemeinsamer Anlagenzustand; nach jedem erledigten Auftrag ist der nächste Spieler am Zug (Entwurf).'
            : value.mode === 'cooperative'
              ? 'Kooperativ: Ihr wählt Aufträge und Loks gemeinsam und rangiert zusammen.'
              : 'Solo: Du wählst nacheinander Aufträge aus geprüften Angeboten.'}{' '}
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

      <Toggle
        label="Betriebsbedingungen und Ereignisse"
        description="Optional: Lok- und Wagenwechsel, Ankunft, Abholung, Nachtschicht, Sound, Dampf, Vorbildbetrieb. Ereignisse wirken erst nach deiner Bestätigung; nicht anwendbare werden übersprungen (Entwurf)."
        checked={value.events.enabled}
        onChange={(enabled) => setEvents({ enabled })}
      />
      {value.events.enabled && (
        <div className="stack">
          <div className="filter-bar">
            <Segmented<EventSettingsTrigger>
              label="Auslösung"
              value={trigger.kind}
              onChange={(kind) =>
                setEvents({
                  trigger: kind === 'afterOrders' ? { kind, count: 2 } : { kind },
                })
              }
              options={[
                { value: 'start', label: 'Zu Beginn' },
                { value: 'afterOrders', label: 'Nach Aufträgen' },
                { value: 'manual', label: 'Manuell' },
              ]}
            />
            {trigger.kind === 'afterOrders' && (
              <div className="inline-field">
                <span>Alle</span>
                <Stepper
                  label="Ereignis nach so vielen erledigten Aufträgen"
                  value={trigger.count}
                  min={1}
                  max={10}
                  onChange={(count) => setEvents({ trigger: { kind: 'afterOrders', count } })}
                />
                <span>Aufträge</span>
              </div>
            )}
            <div className="inline-field">
              <span>Bedingungen gelten</span>
              <Stepper
                label="Dauer atmosphärischer Bedingungen in Aufträgen"
                value={value.events.durationOrders}
                min={1}
                max={10}
                onChange={(durationOrders) => setEvents({ durationOrders })}
              />
              <span>Aufträge</span>
            </div>
          </div>
          <fieldset className="event-kinds">
            <legend>Ereignisarten</legend>
            {eventKinds.map((kind) => (
              <label key={kind} className="event-kinds__item">
                <input
                  type="checkbox"
                  checked={value.events.kinds.includes(kind)}
                  onChange={(event) =>
                    setEvents({
                      kinds: event.target.checked
                        ? [...value.events.kinds, kind]
                        : value.events.kinds.filter((k: EventKind) => k !== kind),
                    })
                  }
                />
                {eventLabels[kind]}
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </Panel>
  );
}

type EventSettingsTrigger = EventSettings['trigger']['kind'];
