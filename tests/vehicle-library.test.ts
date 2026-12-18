// Die Fahrzeugbibliothek ist genau die Fahrzeugdatenbank des Anwenders (data/vehicles/Vehicles.xlsx).
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import libraryJson from '../data/vehicles/vehicles.json';
// @ts-expect-error Das Skript ist reines JavaScript ohne Typdeklaration.
import { readVehicleLibrary } from '../scripts/vehicle-library.mjs';
import {
  hasDigitalCoupling,
  vehicleDataSchema,
  vehicleFromTemplate,
} from '../src/domain/fleet/vehicle';
import { libraryEntries, libraryTemplates } from '../src/library/vehicleLibrary';

describe('Fahrzeugbibliothek aus der Fahrzeugdatenbank', () => {
  it('entspricht exakt der Excel-Datei (sonst: npm run vehicles)', () => {
    expect(libraryJson).toEqual(readVehicleLibrary());
  });

  it('enthält nur Fahrzeuge der Datenbank, Loks vor Wagen wie in der Excel-Datei', () => {
    expect(libraryTemplates.map((template) => template.id)).toEqual(
      libraryEntries.map((entry) => entry.id),
    );
    const kinds = libraryEntries.map((entry) => entry.kind);
    expect(kinds.indexOf('wagon')).toBeGreaterThan(kinds.lastIndexOf('locomotive'));
    expect(kinds.filter((kind) => kind === 'locomotive').length).toBeGreaterThan(0);
    expect(kinds.filter((kind) => kind === 'wagon').length).toBeGreaterThan(0);
  });

  it('verwendet genau die Bilder aus data/vehicles, jedes genau einmal', () => {
    const files = readdirSync('data/vehicles')
      .filter((file) => file.endsWith('.png'))
      .map((file) => `data/vehicles/${file}`)
      .sort();
    expect(libraryEntries.map((entry) => entry.image).sort()).toEqual(files);
  });

  it('übernimmt Werte wie in der Datenbank (Ladung „Keine“ = leer, Einsatzbereit)', () => {
    const byName = new Map(libraryEntries.map((entry) => [entry.name, entry]));
    expect(byName.get('Kesselwagen BP')).toMatchObject({
      number: '581 376',
      manufacturer: 'Piko',
      articleNumber: '24508',
      axles: 4,
      vehicleType: 'Kessel',
      cargo: 'Treibstoff',
      lengthMm: 142,
      coupling: 'nem',
      available: true,
    });
    expect(byName.get('Hochbordwagen')?.cargo).toBe('');
    expect(byName.get('Offener Güterwagen, gealtert')).toMatchObject({
      available: false,
      coupling: 'maerklinHook',
    });
    expect(byName.get('BR 365')).toMatchObject({ coupling: 'nem362', smoke: false, sound: true });
  });

  it('jedes Bibliotheksfahrzeug ist ein gültiger Fuhrpark-Datensatz mit Länge', () => {
    for (const template of libraryTemplates) {
      const data = vehicleFromTemplate(template);
      expect(vehicleDataSchema.safeParse(data).success).toBe(true);
      expect(data.measuredLengthMm).toBeGreaterThan(0);
    }
  });

  it('Digitalkupplung: eigener Schalter, aus der Datenbank von der Kupplungsart abgeleitet', () => {
    for (const template of libraryTemplates) {
      const data = vehicleFromTemplate(template);
      expect(data.digitalCoupling).toBe(data.coupling === 'digital');
    }
    // Ältere Daten ohne Feld: fernbedienbare Kupplungsart; sonst gilt nur der Schalter.
    expect(hasDigitalCoupling({ coupling: 'telex' })).toBe(true);
    expect(hasDigitalCoupling({ coupling: 'nem362' })).toBe(false);
    expect(hasDigitalCoupling({ coupling: 'digital', digitalCoupling: false })).toBe(false);
    expect(hasDigitalCoupling({ coupling: 'nem362', digitalCoupling: true })).toBe(true);
  });
});
