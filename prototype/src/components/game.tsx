// Fachnahe Darstellungsbausteine: Gleisbelegung, Fahrzeuge, Auftragskarten.
import type { ReactNode } from 'react';
import { useDemo } from '../app/DemoContext';
import { traits } from '../data/repository';
import type { DemoOrder, Location, SessionLocomotive } from '../model/types';
import { AssetImage, Badge, DifficultyPlate, Icon, TraitBadge } from './ui';

/**
 * Gleisbelegung eines Standorts. Links liegt die Zufahrt: Position 1 = vorderster Wagen
 * (Spielregeln: „Vorderster = der Zufahrt nächste Wagen“). Freie Stellplätze bis capacityHint.
 */
export function TrackStrip({
  location,
  wagonIds,
  highlight = [],
  compact,
  caption,
}: {
  location: Location;
  wagonIds: readonly string[];
  highlight?: readonly string[];
  compact?: boolean;
  caption?: ReactNode;
}) {
  const { wagons } = useDemo();
  const free = Math.max(0, location.capacityHint - wagonIds.length);
  return (
    <figure className={`track-strip${compact ? ' track-strip--compact' : ''}`}>
      <figcaption className="track-strip__caption">
        <AssetImage
          path={location.image}
          alt=""
          className="track-strip__location"
          showIssue={false}
        />
        <span className="track-strip__name">{location.name}</span>
        <span className="track-strip__count">
          {wagonIds.length}/{location.capacityHint}
        </span>
        {caption}
      </figcaption>
      <ol
        className="track-strip__slots"
        aria-label={`Belegung ${location.name}, vorn an der Zufahrt`}
      >
        <li className="track-strip__access" aria-hidden="true">
          Zufahrt
        </li>
        {wagonIds.map((id, index) => {
          const wagon = wagons.find((w) => w.id === id);
          const isHighlighted = highlight.includes(id);
          return (
            <li key={id} className={`track-strip__slot${isHighlighted ? ' is-highlighted' : ''}`}>
              {wagon && <AssetImage path={wagon.image} alt="" showIssue={false} />}
              <span className="track-strip__label">
                <span className="track-strip__pos">{index + 1}</span>
                {wagon ? `${wagon.name} ${wagon.number}` : id}
              </span>
              {isHighlighted && <span className="visually-hidden">(betroffen)</span>}
            </li>
          );
        })}
        {Array.from({ length: free }, (_, index) => (
          <li key={`free-${index}`} className="track-strip__slot track-strip__slot--free">
            <span className="track-strip__label">frei</span>
          </li>
        ))}
        <li className="track-strip__buffer" aria-hidden="true" />
      </ol>
    </figure>
  );
}

export function LocomotiveWithTrait({
  entry,
  selected,
  onSelect,
  disabled,
}: {
  entry: SessionLocomotive;
  selected?: boolean;
  onSelect?: () => void;
  disabled?: boolean;
}) {
  const { locomotives } = useDemo();
  const locomotive = locomotives.find((l) => l.id === entry.locomotiveId);
  const trait = traits.find((t) => t.id === entry.traitId);
  if (!locomotive) return null;
  const content = (
    <>
      <AssetImage path={locomotive.image} alt={locomotive.name} className="loco-trait__image" />
      <span className="loco-trait__body">
        <span className="loco-trait__name">
          {locomotive.name} <span className="muted small">{locomotive.operator}</span>
        </span>
        {trait && <TraitBadge type={trait.type} name={trait.name} />}
        <span className="loco-trait__meta small muted">
          {entry.completedOrders} Aufträge erledigt
        </span>
      </span>
    </>
  );
  if (!onSelect) return <div className="loco-trait">{content}</div>;
  return (
    <button
      type="button"
      className={`loco-trait loco-trait--selectable${selected ? ' is-selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
      disabled={disabled}
    >
      {content}
      {selected && (
        <span className="loco-trait__check">
          <Icon name="check" size={18} label="ausgewählt" />
        </span>
      )}
    </button>
  );
}

export function OrderCard({
  order,
  locations,
  onChoose,
  footer,
}: {
  order: DemoOrder;
  locations: readonly Location[];
  onChoose?: () => void;
  footer?: ReactNode;
}) {
  const { wagons, locomotives } = useDemo();
  const source = locations.find((l) => l.id === order.sourceLocationId);
  const target = locations.find((l) => l.id === order.targetLocationId);
  return (
    <article className="order-card">
      <header className="order-card__header">
        <span className="order-card__number">Auftrag {String(order.number).padStart(3, '0')}</span>
        <DifficultyPlate difficulty={order.difficulty} size="small" />
      </header>
      <h3 className="order-card__family">{order.family}</h3>
      <p className="order-card__text">{order.text}</p>
      <div className="order-card__route">
        <Badge kind="location" icon="location">
          {source?.name}
        </Badge>
        <span aria-hidden="true">→</span>
        <Badge kind="location" icon="location">
          {target?.name}
        </Badge>
      </div>
      <div className="order-card__wagons">
        {order.wagonIds.map((id) => {
          const wagon = wagons.find((w) => w.id === id);
          return wagon ? (
            <span key={id} className="order-card__wagon">
              <AssetImage path={wagon.image} alt="" showIssue={false} />
              <span className="small">
                {wagon.name} {wagon.number}
              </span>
            </span>
          ) : null;
        })}
      </div>
      <p className="small muted order-card__locos">
        Geeignete Loks:{' '}
        {order.eligibleLocomotiveIds
          .map((id) => locomotives.find((l) => l.id === id)?.name ?? id)
          .join(', ')}
      </p>
      {onChoose && (
        <button type="button" className="btn btn--primary btn--block" onClick={onChoose}>
          Diesen Auftrag übernehmen
        </button>
      )}
      {footer}
    </article>
  );
}
