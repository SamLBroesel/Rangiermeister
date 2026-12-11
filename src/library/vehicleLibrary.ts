// Mitgelieferte Fahrzeugvorlagen aus data/vehicle-library.json (Bild, Achszahl, Prüfvermerk).
// Die Bibliothek enthält keine Bezeichnungen; die folgenden Namen, Bauarten und Ladungen sind aus den
// Grafiken abgeleitete Vorschläge und beim Übernehmen in den eigenen Fuhrpark frei änderbar.
import { z } from 'zod';
import libraryJson from '../../data/vehicle-library.json';
import type { TemplateView } from '../domain/fleet/vehicle';

const libraryEntrySchema = z.object({
  id: z.string(),
  kind: z.enum(['locomotive', 'wagon']),
  image: z.string(),
  measuredLengthMm: z.number().nullable(),
  axles: z.number().nullable(),
  requiresVerification: z.boolean(),
});

const suggestions: Record<string, { name: string; vehicleType: string; cargo: string }> = {
  autotransport: { name: 'Autotransportwagen', vehicleType: 'Autotransport', cargo: 'Pkw' },
  'bauwagen-zweiachsig': { name: 'Bauzugwagen', vehicleType: 'Bauzug', cargo: '' },
  'bp-kessel': { name: 'Kesselwagen BP', vehicleType: 'Kessel', cargo: 'Mineralöl' },
  'db-planenwagen': { name: 'Schiebeplanenwagen', vehicleType: 'Planen', cargo: '' },
  falns: { name: 'Selbstentladewagen Falns', vehicleType: 'Schüttgut', cargo: '' },
  fals: { name: 'Selbstentladewagen Fals', vehicleType: 'Schüttgut', cargo: '' },
  flachwagen: { name: 'Rungenwagen', vehicleType: 'Flach', cargo: '' },
  gatx: { name: 'Kesselwagen GATX', vehicleType: 'Kessel', cargo: '' },
  gedeckt: { name: 'Gedeckter Güterwagen', vehicleType: 'Gedeckt', cargo: 'Stückgut' },
  holz: { name: 'Holztransportwagen', vehicleType: 'Flach', cargo: 'Rundholz' },
  'kohle-zweiachsig': { name: 'Kohlewagen', vehicleType: 'Offen', cargo: 'Kohle' },
  'offener-wagen': { name: 'Offener Güterwagen', vehicleType: 'Offen', cargo: '' },
  schiebewand: { name: 'Schiebewandwagen', vehicleType: 'Gedeckt', cargo: '' },
  schuettgut: { name: 'Schüttgutwagen', vehicleType: 'Schüttgut', cargo: '' },
  schwerlast: { name: 'Schwerlastwagen', vehicleType: 'Flach', cargo: '' },
  'vtg-kessel': { name: 'Kesselwagen VTG', vehicleType: 'Kessel', cargo: '' },
  'br365-db': { name: 'BR 365', vehicleType: 'Diesel-Rangierlok', cargo: '' },
  'br365-railadventure': {
    name: 'BR 365 RailAdventure',
    vehicleType: 'Diesel-Rangierlok',
    cargo: '',
  },
  br80: { name: 'BR 80', vehicleType: 'Dampf-Tenderlok', cargo: '' },
  'dr106-2': { name: 'BR 106', vehicleType: 'Diesel-Rangierlok', cargo: '' },
  g6: { name: 'G 6', vehicleType: 'Diesel-Rangierlok', cargo: '' },
};

export const libraryTemplates: readonly TemplateView[] = z
  .array(libraryEntrySchema)
  .parse(libraryJson)
  .map((entry) => {
    const suggestion = suggestions[entry.id];
    return {
      id: entry.id,
      builtIn: true,
      kind: entry.kind,
      name: suggestion?.name ?? entry.id,
      axles: entry.axles,
      vehicleType: suggestion?.vehicleType ?? '',
      cargo: suggestion?.cargo ?? '',
      image: { kind: 'library', path: entry.image },
      nominalLengthMm: entry.measuredLengthMm,
      requiresVerification: entry.requiresVerification,
    };
  });
