import { hasDigitalCoupling, type Vehicle } from '../fleet/vehicle';
import type { SessionVehicle } from './session';

export type Eligibility =
  { eligible: true; vehicle: SessionVehicle } | { eligible: false; reason: string };

/** Nur einsatzbereite Fahrzeuge mit gemessener Länge nehmen an einer Aufstellung teil. */
export function sessionVehicleOf(vehicle: Vehicle): Eligibility {
  if (!vehicle.available) return { eligible: false, reason: 'nicht einsatzbereit' };
  if (vehicle.measuredLengthMm === null)
    return { eligible: false, reason: 'Länge nicht vermessen' };
  return {
    eligible: true,
    vehicle: {
      id: vehicle.id,
      kind: vehicle.kind,
      name: vehicle.name,
      number: vehicle.number,
      operator: vehicle.operator,
      axles: vehicle.axles,
      buildYear: vehicle.buildYear ?? null,
      lengthMm: vehicle.measuredLengthMm,
      vehicleType: vehicle.vehicleType,
      cargo: vehicle.cargo,
      image: vehicle.image,
      coupling: vehicle.coupling,
      light: vehicle.light,
      sound: vehicle.sound,
      smoke: vehicle.smoke,
      digitalCoupling: hasDigitalCoupling(vehicle),
    },
  };
}
