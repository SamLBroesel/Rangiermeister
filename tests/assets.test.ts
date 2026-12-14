import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Das Build-Skript ist reines JavaScript ohne Typdeklaration.
import { toAssetName as scriptAssetName } from '../scripts/prepare-assets.mjs';
import { libraryTemplates } from '../src/library/vehicleLibrary';
import {
  imageIssues,
  libraryImageUrl,
  locationImages,
  toAssetName,
  vehicleImageName,
} from '../src/ui/assets';
// @ts-expect-error Das Skript ist reines JavaScript ohne Typdeklaration.
import { vehicleImageName as scriptVehicleName } from '../scripts/vehicle-library.mjs';

describe('Bildpfade', () => {
  it('benennt Grafiken wie das Asset-Skript', () => {
    for (const folder of ['locations', 'icons']) {
      const dir = join('branding', folder);
      if (!existsSync(dir)) continue;
      for (const file of readdirSync(dir)) {
        expect(toAssetName(file)).toBe(scriptAssetName(file));
      }
    }
  });

  it('findet alle Standortgrafiken unter branding/locations', () => {
    for (const image of locationImages) {
      expect(existsSync(join('branding', 'locations', image.file))).toBe(true);
      expect(toAssetName(image.file)).toBe(image.key);
    }
  });

  it('verweist für jede Bibliotheksvorlage auf ein vorhandenes Bild der Fahrzeugdatenbank', () => {
    for (const template of libraryTemplates) {
      expect(template.image?.kind).toBe('library');
      if (template.image?.kind !== 'library') continue;
      expect(template.image.path).toMatch(/^data\/vehicles\//);
      expect(existsSync(template.image.path)).toBe(true);
      expect(libraryImageUrl(template.image.path)).toMatch(
        /^\.?\/?assets\/vehicles\/[a-z0-9-]+\.webp$/,
      );
    }
  });

  it('benennt Fahrzeugbilder wie das Import-Skript, eindeutig', () => {
    const files = readdirSync(join('data', 'vehicles')).filter((file) => file.endsWith('.png'));
    const names = files.map((file) => vehicleImageName(file));
    expect(new Set(names).size).toBe(files.length);
    for (const file of files) expect(vehicleImageName(file)).toBe(scriptVehicleName(file));
  });

  it('liefert frühere Fahrzeuggrafiken aus branding/ nicht mehr aus', () => {
    expect(libraryImageUrl('branding/wagons/gedeckt.png')).toBeNull();
    expect(libraryImageUrl('branding/locomotives/g6.png')).toBeNull();
    for (const path of Object.keys(imageIssues)) expect(existsSync(path)).toBe(true);
  });
});
