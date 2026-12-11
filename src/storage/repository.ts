// Schreib- und Lesezugriffe auf die lokale Datenbank. Jede Änderung prüft die erwartete Revision
// (gleichzeitige Bearbeitung in einem zweiten Tab wird erkannt statt überschrieben), erhöht die
// Revision und setzt updatedAt. Löschen setzt einen Tombstone.
import { newMeta, systemClock, tombstone, touch, type Clock } from '../domain/entity';
import {
  templateDataSchema,
  templateSchemaVersion,
  vehicleDataSchema,
  vehicleSchemaVersion,
  type OwnTemplate,
  type TemplateData,
  type Vehicle,
  type VehicleData,
  type VehicleKind,
} from '../domain/fleet/vehicle';
import type { TrackSystem } from '../domain/track/catalog';
import {
  layoutSchemaVersion,
  type Layout,
  type LayoutContent,
  type LayoutOrigin,
} from '../domain/track/layout';
import { validateLayout } from '../domain/track/validation';
import { sha256Hex, validateImage, type StoredAsset } from './assets';
import type { RangiermeisterDatabase } from './db';

export class ConcurrentEditError extends Error {
  constructor(what: string) {
    super(`${what} wurde inzwischen an anderer Stelle geändert. Bitte neu laden.`);
    this.name = 'ConcurrentEditError';
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} wurde nicht gefunden.`);
    this.name = 'NotFoundError';
  }
}

export class ReleaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReleaseError';
  }
}

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'de');

export class Repository {
  constructor(
    readonly db: RangiermeisterDatabase,
    private readonly clock: Clock = systemClock,
  ) {}

  // ---------- Anlagen ----------

  async listLayouts(): Promise<Layout[]> {
    const all = await this.db.layouts.toArray();
    return all.filter((layout) => !layout.deleted).sort(byName);
  }

  async getLayout(id: string): Promise<Layout | undefined> {
    const layout = await this.db.layouts.get(id);
    return layout && !layout.deleted ? layout : undefined;
  }

  async createLayout(
    content: LayoutContent,
    trackSystemId: string,
    origin: LayoutOrigin,
  ): Promise<Layout> {
    const layout: Layout = {
      ...newMeta(layoutSchemaVersion, this.clock),
      ...structuredClone(content),
      trackSystemId,
      status: 'draft',
      origin,
    };
    await this.db.layouts.add(layout);
    return layout;
  }

  /** Speichert bearbeiteten Inhalt als Entwurf; eine bestehende Freigabe entfällt. */
  async saveLayoutContent(
    id: string,
    content: LayoutContent,
    expectedRevision: number,
  ): Promise<Layout> {
    return this.db.transaction('rw', this.db.layouts, async () => {
      const current = await this.requireCurrent(id, expectedRevision);
      const next: Layout = {
        ...touch(current, this.clock),
        ...structuredClone(content),
        status: 'draft',
      };
      await this.db.layouts.put(next);
      return next;
    });
  }

  /** Freigabe nur, wenn die Validierung fehlerfrei ist (u. a. keine unverifizierte Geometrie). */
  async releaseLayout(id: string, expectedRevision: number, system: TrackSystem): Promise<Layout> {
    return this.db.transaction('rw', this.db.layouts, async () => {
      const current = await this.requireCurrent(id, expectedRevision);
      const result = validateLayout(current, system);
      if (!result.canRelease) {
        throw new ReleaseError(
          `Freigabe nicht möglich: ${result.errorCount} Fehler in der Validierung.`,
        );
      }
      const next: Layout = { ...touch(current, this.clock), status: 'released' };
      await this.db.layouts.put(next);
      return next;
    });
  }

  async renameLayout(id: string, name: string, expectedRevision: number): Promise<Layout> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Der Name darf nicht leer sein.');
    return this.db.transaction('rw', this.db.layouts, async () => {
      const current = await this.requireCurrent(id, expectedRevision);
      const next: Layout = { ...touch(current, this.clock), name: trimmed };
      await this.db.layouts.put(next);
      return next;
    });
  }

  async deleteLayout(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.layouts, async () => {
      const current = await this.db.layouts.get(id);
      if (!current || current.deleted) return;
      await this.db.layouts.put(tombstone(current, this.clock));
    });
  }

  private async requireCurrent(id: string, expectedRevision: number): Promise<Layout> {
    const current = await this.db.layouts.get(id);
    if (!current || current.deleted) throw new NotFoundError('Die Anlage');
    if (current.revision !== expectedRevision) throw new ConcurrentEditError('Die Anlage');
    return current;
  }

  // ---------- Fahrzeuge ----------

  async listVehicles(kind?: VehicleKind): Promise<Vehicle[]> {
    const all = await this.db.vehicles.toArray();
    return all
      .filter((vehicle) => !vehicle.deleted && (!kind || vehicle.kind === kind))
      .sort(byName);
  }

  async createVehicle(data: VehicleData, templateId: string | null): Promise<Vehicle> {
    const parsed = vehicleDataSchema.parse(data);
    const vehicle: Vehicle = {
      ...newMeta(vehicleSchemaVersion, this.clock),
      ...parsed,
      templateId,
    };
    await this.db.vehicles.add(vehicle);
    return vehicle;
  }

  async updateVehicle(id: string, data: VehicleData, expectedRevision: number): Promise<Vehicle> {
    const parsed = vehicleDataSchema.parse(data);
    return this.db.transaction('rw', this.db.vehicles, async () => {
      const current = await this.db.vehicles.get(id);
      if (!current || current.deleted) throw new NotFoundError('Das Fahrzeug');
      if (current.revision !== expectedRevision) throw new ConcurrentEditError('Das Fahrzeug');
      const next: Vehicle = { ...touch(current, this.clock), ...parsed };
      await this.db.vehicles.put(next);
      return next;
    });
  }

  async deleteVehicle(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.vehicles, async () => {
      const current = await this.db.vehicles.get(id);
      if (!current || current.deleted) return;
      await this.db.vehicles.put(tombstone(current, this.clock));
    });
  }

  // ---------- Eigene Vorlagen ----------

  async listTemplates(): Promise<OwnTemplate[]> {
    const all = await this.db.templates.toArray();
    return all.filter((template) => !template.deleted).sort(byName);
  }

  async createTemplate(data: TemplateData): Promise<OwnTemplate> {
    const parsed = templateDataSchema.parse(data);
    const template: OwnTemplate = { ...newMeta(templateSchemaVersion, this.clock), ...parsed };
    await this.db.templates.add(template);
    return template;
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.templates, async () => {
      const current = await this.db.templates.get(id);
      if (!current || current.deleted) return;
      await this.db.templates.put(tombstone(current, this.clock));
    });
  }

  // ---------- Bilder ----------

  /** Speichert ein geprüftes Bild und liefert seine ID (SHA-256). */
  async putImage(file: Blob): Promise<string> {
    const mimeType = await validateImage(file);
    const id = await sha256Hex(file);
    const existing = await this.db.assets.get(id);
    if (!existing) {
      const asset: StoredAsset = {
        id,
        blob: file,
        mimeType,
        size: file.size,
        createdAt: this.clock(),
      };
      await this.db.assets.put(asset);
    }
    return id;
  }

  async getImage(id: string): Promise<Blob | undefined> {
    return (await this.db.assets.get(id))?.blob;
  }
}
