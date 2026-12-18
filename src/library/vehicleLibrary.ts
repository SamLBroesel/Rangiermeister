// Fahrzeugbibliothek = Fahrzeugdatenbank des Anwenders (data/vehicles/Vehicles.xlsx, per
// `npm run vehicles` nach data/vehicles/vehicles.json übertragen). Andere Fahrzeuge und Bilder
// enthält die Bibliothek nicht. Die Daten werden beim Übernehmen vollständig in den Fuhrpark
// kopiert (einschließlich Länge, Kupplung, Ausstattung und Einsatzbereitschaft).
import { z } from 'zod';
import libraryJson from '../../data/vehicles/vehicles.json';
import { couplingTypes, type TemplateView } from '../domain/fleet/vehicle';

const libraryEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(['locomotive', 'wagon']),
  name: z.string().min(1),
  number: z.string(),
  operator: z.string(),
  manufacturer: z.string(),
  articleNumber: z.string(),
  axles: z.number().int().nullable(),
  vehicleType: z.string(),
  cargo: z.string(),
  image: z.string().regex(/^data\/vehicles\/[^/\\]+\.png$/),
  lengthMm: z.number().int(),
  coupling: z.enum(couplingTypes),
  light: z.boolean(),
  sound: z.boolean(),
  smoke: z.boolean(),
  /** Fehlt in der Fahrzeugdatenbank; dann aus der Kupplungsart „Digitalkupplung“ abgeleitet. */
  digitalCoupling: z.boolean().optional(),
  available: z.boolean(),
});

export type LibraryEntry = z.infer<typeof libraryEntrySchema>;

export const libraryEntries: readonly LibraryEntry[] = z
  .array(libraryEntrySchema)
  .parse(libraryJson);

export const libraryTemplates: readonly TemplateView[] = libraryEntries.map((entry) => {
  const image = { kind: 'library' as const, path: entry.image };
  return {
    id: entry.id,
    builtIn: true,
    kind: entry.kind,
    name: entry.name,
    axles: entry.axles,
    vehicleType: entry.vehicleType,
    cargo: entry.cargo,
    image,
    nominalLengthMm: entry.lengthMm,
    requiresVerification: false,
    vehicle: {
      kind: entry.kind,
      name: entry.name,
      number: entry.number,
      operator: entry.operator,
      manufacturer: entry.manufacturer,
      articleNumber: entry.articleNumber,
      axles: entry.axles,
      buildYear: null,
      vehicleType: entry.vehicleType,
      cargo: entry.cargo,
      image,
      measuredLengthMm: entry.lengthMm,
      coupling: entry.coupling,
      light: entry.light,
      sound: entry.sound,
      smoke: entry.smoke,
      digitalCoupling: entry.digitalCoupling ?? entry.coupling === 'digital',
      available: entry.available,
      notes: '',
    },
  };
});
