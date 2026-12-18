import { hasDigitalCoupling, type CouplingType } from '../domain/fleet/vehicle';
import { assetUrl } from './assets';

/** Ausstattung in fester Reihenfolge: Licht, Sound, Rauch, Digitalkupplung (18.12.2026). */
const features = [
  { key: 'light', label: 'Licht', icon: 'licht' },
  { key: 'sound', label: 'Sound', icon: 'sound' },
  { key: 'smoke', label: 'Rauch', icon: 'rauch' },
  { key: 'digitalCoupling', label: 'Digitalkupplung', icon: 'kupplung' },
] as const;

interface FeatureSource {
  light: boolean;
  sound: boolean;
  smoke: boolean;
  digitalCoupling?: boolean;
  coupling: CouplingType;
}

/**
 * Ausstattung als Bildicons (branding/icons): farbig = vorhanden, grau und durchgestrichen = nicht
 * vorhanden; Name und ja/nein als Tooltip und für Screenreader.
 */
export function VehicleFeatures({
  vehicle,
  size = 'medium',
}: {
  vehicle: FeatureSource;
  size?: 'small' | 'medium';
}) {
  const has = (key: (typeof features)[number]['key']) =>
    key === 'digitalCoupling' ? hasDigitalCoupling(vehicle) : vehicle[key];
  return (
    <ul className={`vehicle-features vehicle-features--${size}`} aria-label="Ausstattung">
      {features.map(({ key, label, icon }) => {
        const yes = has(key);
        const text = `${label}: ${yes ? 'ja' : 'nein'}`;
        return (
          <li key={key} className={yes ? 'is-on' : 'is-off'} title={text}>
            <img src={assetUrl(`icons/${icon}.webp`)} alt="" draggable={false} />
            <span className="visually-hidden">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}
