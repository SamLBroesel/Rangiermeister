import type { ReactNode } from 'react';
import type { SessionVehicle } from '../../domain/session/session';
import {
  difficultyLabels,
  orderFamilyLabels,
  type Difficulty,
  type OrderOffer,
} from '../../domain/shunting/order';
import type { LayoutContent } from '../../domain/track/layout';
import { plural } from '../../domain/text';
import { assetUrl } from '../../ui/assets';
import { Badge } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';

const difficultyImage: Record<Difficulty, string> = {
  easy: 'icons/leicht.webp',
  medium: 'icons/mittel.webp',
  hard: 'icons/schwer.webp',
};

/** Messingplakette für die Schwierigkeit – Einstufung, keine Punktwertung. */
export function DifficultyPlate({
  difficulty,
  size = 'normal',
}: {
  difficulty: Difficulty;
  size?: 'small' | 'normal';
}) {
  return (
    <span className={`difficulty difficulty--${size}`}>
      <img src={assetUrl(difficultyImage[difficulty])} alt="" loading="lazy" />
      <span className="difficulty__label">{difficultyLabels[difficulty]}</span>
    </span>
  );
}

export function OrderCard({
  offer,
  number,
  content,
  vehicles,
  footer,
  kind = 'Angebot',
}: {
  offer: OrderOffer;
  number: number;
  content: LayoutContent;
  vehicles: readonly SessionVehicle[];
  footer?: ReactNode;
  kind?: 'Angebot' | 'Auftrag';
}) {
  const locationName = (id: string) =>
    content.locations.find((location) => location.id === id)?.name ?? id;
  const vehicleOf = (id: string) => vehicles.find((vehicle) => vehicle.id === id);
  const label = (id: string) => {
    const vehicle = vehicleOf(id);
    return vehicle ? [vehicle.name, vehicle.number].filter(Boolean).join(' ') : id;
  };
  const moves = offer.solution.moves.length;
  const swap = offer.family === 'swap';
  const left = swap ? offer.sourceLocationIds.slice(0, 1) : offer.sourceLocationIds;
  const right = swap
    ? offer.sourceLocationIds.slice(1)
    : offer.targetLocationIds.filter((id) => !offer.sourceLocationIds.includes(id));
  return (
    <article
      className="order-card"
      aria-label={`${kind} ${number}: ${orderFamilyLabels[offer.family]}`}
    >
      <header className="order-card__header">
        <span className="order-card__number">
          {kind} {String(number).padStart(kind === 'Auftrag' ? 3 : 1, '0')}
        </span>
        <DifficultyPlate difficulty={offer.difficulty} size="small" />
      </header>
      <h3 className="order-card__family">{orderFamilyLabels[offer.family]}</h3>
      <p className="order-card__text">{offer.text}</p>
      <div className="order-card__route">
        {left.map((id) => (
          <Badge key={`s-${id}`} kind="location" icon="location">
            {locationName(id)}
          </Badge>
        ))}
        {right.length > 0 && <span aria-hidden="true">{swap ? '⇄' : '→'}</span>}
        {right.map((id) => (
          <Badge key={`t-${id}`} kind="location" icon="location">
            {locationName(id)}
          </Badge>
        ))}
      </div>
      <div className="order-card__wagons">
        {offer.wagonIds.map((id) => (
          <span key={id} className="order-card__wagon">
            <VehicleImage image={vehicleOf(id)?.image ?? null} alt="" />
            <span className="small">{label(id)}</span>
          </span>
        ))}
      </div>
      <p className="small muted order-card__locos">
        Geeignete Loks: {offer.eligibleLocoIds.map(label).join(', ')}
      </p>
      <p className="small order-card__proof">
        <Badge kind="positive" icon="check">
          Lösung nachgewiesen
        </Badge>{' '}
        {plural(moves, 'Fahrt', 'Fahrten')} mit {label(offer.solution.locoId)}
        {offer.solution.optimal ? ' (kürzeste im Modell)' : ''}, unabhängig nachgespielt.
      </p>
      {footer}
    </article>
  );
}
