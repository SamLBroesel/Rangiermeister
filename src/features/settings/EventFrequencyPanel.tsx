// Einstellungen: Häufigkeit je Ereignisart (aus, selten, normal, häufig) für alle Betriebstage.
import { useBaseChances, useEventFrequencies } from '../../app/eventFrequencies';
import { frequencyWeights } from '../../domain/frequency';
import {
  defaultEventFrequencies,
  eventDescriptions,
  eventKinds,
  eventLabels,
} from '../../domain/session/events';
import { Button, Panel } from '../../ui/components';
import { BaseChanceSlider } from './BaseChanceSlider';
import { FrequencyRow } from './FrequencyRow';

export function EventFrequencyPanel() {
  const [values, setValues] = useEventFrequencies();
  const [chances, setChances] = useBaseChances();
  const total = eventKinds.reduce((sum, kind) => sum + frequencyWeights[values[kind]], 0);
  return (
    <Panel title="Ereignisse">
      <p className="small muted">
        Ob ein Ereignis eintritt, bestimmt der Basiswert. Welches eintritt, bestimmen diese
        Häufigkeiten (selten 1, normal 2, häufig 4 Anteile). Nicht anwendbare Ereignisse fallen
        heraus; ihr Anteil verteilt sich auf die übrigen.
      </p>
      <p className="small">
        Ereignisse gibt es nur in Betriebstagen, bei denen beim Aufstellen unter „Optionen“ der
        Schalter „Betriebsbedingungen und Ereignisse“ eingeschaltet ist. Die Wahl wird für den
        nächsten Betriebstag gemerkt.
      </p>
      <BaseChanceSlider
        id="base-event-chance"
        label="Wahrscheinlichkeit eines Ereignisses"
        value={chances.event}
        onChange={(event) => setChances({ ...chances, event })}
        help="Basiswert: Zu jedem Auslösezeitpunkt (Beginn, nach jedem erledigten Auftrag) tritt mit dieser Wahrscheinlichkeit ein Ereignis ein."
      />
      <div className="event-frequencies">
        {eventKinds.map((kind) => (
          <FrequencyRow
            key={kind}
            label={eventLabels[kind]}
            description={eventDescriptions[kind]}
            value={values[kind]}
            total={total}
            onChange={(value) => setValues({ ...values, [kind]: value })}
          />
        ))}
      </div>
      <Button size="small" variant="ghost" onClick={() => setValues(defaultEventFrequencies)}>
        Vorgaben wiederherstellen
      </Button>
    </Panel>
  );
}
