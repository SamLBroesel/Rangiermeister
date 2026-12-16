// Einstellungen: Häufigkeit je Ereignisart (aus, selten, normal, häufig) für alle Betriebstage.
import { useEventFrequencies } from '../../app/eventFrequencies';
import { frequencyWeights } from '../../domain/frequency';
import { defaultEventFrequencies, eventKinds, eventLabels } from '../../domain/session/events';
import { Button, Panel } from '../../ui/components';
import { FrequencyRow } from './FrequencyRow';

export function EventFrequencyPanel() {
  const [values, setValues] = useEventFrequencies();
  const total = eventKinds.reduce((sum, kind) => sum + frequencyWeights[values[kind]], 0);
  return (
    <Panel title="Ereignisse">
      <p className="small muted">
        Ob ein Ereignis eintritt, bestimmt die Wahrscheinlichkeit in der Aufstellung. Welches
        eintritt, bestimmen diese Häufigkeiten (selten 1, normal 2, häufig 4 Anteile). Nicht
        anwendbare Ereignisse fallen heraus; ihr Anteil verteilt sich auf die übrigen.
      </p>
      <div className="event-frequencies">
        {eventKinds.map((kind) => (
          <FrequencyRow
            key={kind}
            label={eventLabels[kind]}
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
