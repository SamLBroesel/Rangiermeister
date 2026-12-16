// Eine Zeile „Name – aus/selten/normal/häufig“ mit ungefährem Anteil (Einstellungen).
import type { ReactNode } from 'react';
import {
  frequencies,
  frequencyLabels,
  frequencyWeights,
  type Frequency,
} from '../../domain/frequency';
import { Segmented } from '../../ui/components';

export function FrequencyRow({
  label,
  value,
  total,
  description,
  onChange,
}: {
  label: string;
  value: Frequency;
  /** Summe aller Gewichte der Liste, für den Anteil. */
  total: number;
  description?: ReactNode;
  onChange: (value: Frequency) => void;
}) {
  const weight = frequencyWeights[value];
  return (
    <div className="event-frequencies__row">
      <span className="event-frequencies__label">
        {label}
        <span className="small muted">
          {weight > 0 && total > 0 ? ` ca. ${Math.round((weight / total) * 100)} %` : ''}
        </span>
        {description && <span className="event-frequencies__text small muted">{description}</span>}
      </span>
      <Segmented
        label={`Häufigkeit ${label}`}
        value={value}
        onChange={onChange}
        options={frequencies.map((option) => ({ value: option, label: frequencyLabels[option] }))}
      />
    </div>
  );
}
