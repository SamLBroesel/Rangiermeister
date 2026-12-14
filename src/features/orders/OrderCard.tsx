import type { ReactNode } from 'react';
import type { SessionVehicle } from '../../domain/session/session';
import {
  difficultyLabels,
  orderFamilyLabels,
  type Difficulty,
  type OrderOffer,
} from '../../domain/shunting/order';
import type { LayoutContent } from '../../domain/track/layout';
import { assetUrl, locationImageUrl } from '../../ui/assets';
import { Icon } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';

/** Zugeschnittene Messingplaketten (scripts/prepare-assets.mjs, „extras“). */
const difficultyImage: Record<Difficulty, string> = {
  easy: 'icons/leicht-plakette.webp',
  medium: 'icons/mittel-plakette.webp',
  hard: 'icons/schwer-plakette.webp',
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

function LocationTile({ content, id }: { content: LayoutContent; id: string }) {
  const location = content.locations.find((entry) => entry.id === id);
  return (
    <span className="order-card__location">
      <span className="order-card__location-image">
        {location?.imageKey ? (
          <img src={locationImageUrl(location.imageKey)} alt="" loading="lazy" />
        ) : (
          <Icon name="location" size={28} />
        )}
      </span>
      <span className="order-card__location-name">{location?.name ?? id}</span>
    </span>
  );
}

/** Auftrag als Spielkarte (Vorderseite: branding/backgrounds/Kartenfront.png). */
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
  const vehicleOf = (id: string) => vehicles.find((vehicle) => vehicle.id === id);
  const label = (id: string) => vehicleOf(id)?.name ?? id;
  const swap = offer.family === 'swap';
  // Herkunft → Ziel; liegt alles in einem Standort (Umsortieren, Räumen), nur dieser.
  const sources = offer.sourceLocationIds.filter((id) => !offer.targetLocationIds.includes(id));
  const left = swap
    ? offer.sourceLocationIds.slice(0, 1)
    : sources.length > 0
      ? sources
      : offer.targetLocationIds.length > 0
        ? []
        : offer.sourceLocationIds;
  const right = swap ? offer.sourceLocationIds.slice(1) : offer.targetLocationIds;
  return (
    <div className="order-slot">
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
        <div className="order-card__route">
          {left.map((id) => (
            <LocationTile key={`s-${id}`} content={content} id={id} />
          ))}
          {left.length > 0 && right.length > 0 && (
            <span className="order-card__arrow" aria-hidden="true">
              {swap ? '⇄' : '→'}
            </span>
          )}
          {right.map((id) => (
            <LocationTile key={`t-${id}`} content={content} id={id} />
          ))}
        </div>
        <p className="order-card__text">{offer.text}</p>
        <div className="order-card__wagons">
          {offer.wagonIds.map((id) => (
            <span key={id} className="order-card__wagon">
              <VehicleImage image={vehicleOf(id)?.image ?? null} alt="" />
              <span className="order-card__wagon-name">{label(id)}</span>
            </span>
          ))}
        </div>
        <p className="order-card__locos">
          Geeignete Loks: {offer.eligibleLocoIds.map(label).join(', ')}
        </p>
      </article>
      {footer && <div className="order-slot__actions">{footer}</div>}
    </div>
  );
}
