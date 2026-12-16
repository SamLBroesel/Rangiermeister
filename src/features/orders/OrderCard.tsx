import type { ReactNode } from 'react';
import { InfoHint } from '../../ui/HintLayer';
import { traitText, type Session, type SessionVehicle } from '../../domain/session/session';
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
import { TraitBadge } from '../session/SetupView';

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

export function LocationTile({ content, id }: { content: LayoutContent; id: string }) {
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
              <VehicleImage image={vehicleOf(id)?.image ?? null} alt={label(id)} />
            </span>
          ))}
        </div>
      </article>
      {footer && <div className="order-slot__actions">{footer}</div>}
    </div>
  );
}

/** Lok als Karte (Rahmen wie die Auftragskarten): Name, Bild, Ausstattung, Eigenschaft, Erklärung. */
export function LocoCard({
  vehicle,
  trait,
  name,
  suspendedBy,
  outOfService,
  outOfServiceLabel = 'Außer Dienst',
}: {
  vehicle: SessionVehicle | undefined;
  trait: Session['traits'][number] | undefined;
  name: string;
  /** Ereignis, wegen dessen die Eigenschaft gerade ruht (Stempel über dem Text). */
  suspendedBy?: string;
  /** Grund, aus dem die Lok wegen eines Ereignisses aussetzt (Stempel über der Karte). */
  outOfService?: string;
  /** Text des Stempels bei Sperre (Vorgabe „Außer Dienst“). */
  outOfServiceLabel?: string;
}) {
  return (
    <article
      className={`loco-card${outOfService ? ' loco-card--out' : ''}`}
      aria-label={name}
      title={outOfService}
    >
      {outOfService && (
        <>
          <span className="loco-card__stamp loco-card__stamp--out" aria-hidden="true">
            {outOfServiceLabel}
          </span>
          <span className="visually-hidden">
            {outOfServiceLabel}: {outOfService}
          </span>
          <span className="loco-card__out-info">
            <InfoHint text={outOfService} label={outOfServiceLabel} />
          </span>
        </>
      )}
      <h3 className="loco-card__name">{name}</h3>
      <VehicleImage image={vehicle?.image ?? null} alt="" className="loco-card__image" />
      {vehicle && (
        <ul className="loco-card__features" aria-label="Ausstattung">
          {(
            [
              ['Sound', vehicle.sound],
              ['Licht', vehicle.light],
              ['Rauch', vehicle.smoke],
              ['Digitalkupplung', vehicle.coupling === 'digital'],
            ] as const
          ).map(([label, yes]) => (
            <li key={label} className={yes ? '' : 'loco-card__feature--no'}>
              {label}: {yes ? 'ja' : 'nein'}
            </li>
          ))}
        </ul>
      )}
      {trait ? (
        <>
          <TraitBadge trait={trait} />
          {suspendedBy ? (
            <div className="loco-card__suspended">
              <p className="loco-card__trait">{traitText(trait)}</p>
              <span className="loco-card__stamp" aria-hidden="true">
                {suspendedBy}
              </span>
              <span className="visually-hidden">
                Eigenschaft gilt derzeit nicht ({suspendedBy}).
              </span>
            </div>
          ) : (
            <p className="loco-card__trait">{traitText(trait)}</p>
          )}
        </>
      ) : (
        <p className="loco-card__trait loco-card__trait--none">Ohne Eigenschaft</p>
      )}
    </article>
  );
}
