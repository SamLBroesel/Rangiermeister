import { useState } from 'react';
import {
  isVerifiedGeometry,
  trackTypeLabels,
  type CatalogItem,
  type TrackSystem,
} from '../../domain/track/catalog';
import { Segmented } from '../../ui/components';
import { trackIconUrl } from './trackIcons';

type Filter = 'all' | 'straight' | 'curve' | 'switch' | 'buffer';

const filterMatches: Record<Filter, (item: CatalogItem) => boolean> = {
  all: () => true,
  straight: (item) => item.type === 'straight',
  curve: (item) => item.type === 'curve',
  switch: (item) => ['turnout', 'curvedTurnout', 'crossing', 'doubleSlip'].includes(item.type),
  buffer: (item) => item.type === 'buffer',
};

function lockReason(item: CatalogItem): string | null {
  if (isVerifiedGeometry(item)) return null;
  if (item.geometryStatus === 'review') return 'Geometrie in Prüfung';
  return 'Nicht freigegeben';
}

/** Gleisbibliothek: Antippen setzt das Gleis am gewählten Anschluss bzw. in der Mitte ein. */
export function Palette({
  system,
  disabled,
  attachLabel,
  onAdd,
}: {
  system: TrackSystem;
  disabled: boolean;
  attachLabel: string;
  onAdd: (articleNumber: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const items = system.items.filter(filterMatches[filter]);
  return (
    <section className="editor__palette" aria-label="Gleisbibliothek">
      <header className="editor__palette-head">
        <h2>Bibliothek</h2>
        <Segmented<Filter>
          label="Gleisarten filtern"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'straight', label: 'Gerade' },
            { value: 'curve', label: 'Bögen' },
            { value: 'switch', label: 'Weichen' },
            { value: 'buffer', label: 'Prellböcke' },
          ]}
        />
      </header>
      <p className="small muted palette__hint">{attachLabel}</p>
      <ul className="palette">
        {items.map((item) => {
          const reason = lockReason(item);
          const icon = trackIconUrl(system.id, item.icon);
          return (
            <li key={item.articleNumber}>
              <button
                type="button"
                className="palette__item"
                disabled={disabled || reason !== null}
                onClick={() => onAdd(item.articleNumber)}
                title={reason ?? `${item.articleNumber} ${item.name} einsetzen`}
              >
                {icon && <img src={icon} alt="" className="palette__icon" loading="lazy" />}
                <span className="palette__text">
                  <strong>{item.articleNumber}</strong>
                  <span>{item.name}</span>
                  <span className="small muted">
                    {trackTypeLabels[item.type]}
                    {item.lengthMm ? ` · ${Math.round(item.lengthMm * 10) / 10} mm` : ''}
                    {item.angleDeg ? ` · ${item.angleDeg}°` : ''}
                  </span>
                </span>
                {reason && <span className="palette__flag palette__flag--lock">{reason}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
