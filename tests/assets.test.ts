import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Das Build-Skript ist reines JavaScript ohne Typdeklaration.
import { toAssetName as scriptAssetName } from '../scripts/prepare-assets.mjs';
import { libraryTemplates } from '../src/library/vehicleLibrary';
import { brandingImageUrl, locationImages, toAssetName } from '../src/ui/assets';

describe('Bildpfade', () => {
  it('benennt Grafiken wie das Asset-Skript', () => {
    for (const folder of ['locations', 'wagons', 'locomotives', 'icons']) {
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

  it('verweist für jede Bibliotheksvorlage auf eine vorhandene Grafik', () => {
    for (const template of libraryTemplates) {
      expect(template.image?.kind).toBe('library');
      if (template.image?.kind !== 'library') continue;
      expect(existsSync(template.image.path)).toBe(true);
      expect(brandingImageUrl(template.image.path)).toMatch(/^\.?\/?assets\/[\w-]+\/[\w-]+\.webp$/);
    }
  });
});
