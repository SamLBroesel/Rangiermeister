import { useState } from 'react';
import {
  locationPurposeLabels,
  type LayoutContent,
  type SlotRole,
} from '../../domain/track/layout';
import {
  addLocation,
  addSlot,
  assignPieces,
  removeLocation,
  removeSlot,
  unassignPieces,
  setLocationPurpose,
  updateLocation,
} from '../../domain/track/locations';
import type { TrackSystem } from '../../domain/track/catalog';
import { farEndLabels, locationGeometry } from '../../domain/track/locationGeometry';
import { locationImages } from '../../ui/assets';
import { Button, EmptyState } from '../../ui/components';

/**
 * Standorte (Lade-, Abstell- und Lokgleise) mit Zufahrt, Kapazitätshinweis und Stellplätzen.
 * Kapazitäten sind nur Hinweise; die maßgebliche Prüfung folgt mit dem Solver über Längen.
 */
export function LocationsPanel({
  content,
  system,
  selectedIds,
  readOnly,
  onChange,
  onSelect,
}: {
  content: LayoutContent;
  system: TrackSystem;
  selectedIds: readonly string[];
  readOnly: boolean;
  onChange: (next: LayoutContent) => void;
  onSelect: (pieceIds: string[]) => void;
}) {
  const [newName, setNewName] = useState('');
  const create = () => {
    const name = newName.trim() || `Standort ${content.locations.length + 1}`;
    onChange(addLocation(content, name, selectedIds).content);
    setNewName('');
  };

  return (
    <section className="locations-panel" aria-label="Standorte">
      {!readOnly && (
        <form
          className="locations-panel__new"
          onSubmit={(event) => {
            event.preventDefault();
            create();
          }}
        >
          <label className="field">
            <span className="field__label">Neuer Standort</span>
            <input
              className="input"
              value={newName}
              maxLength={60}
              placeholder="z. B. Güterschuppen"
              onChange={(event) => setNewName(event.target.value)}
            />
            <span className="field__hint">
              {selectedIds.length
                ? `Übernimmt die ${selectedIds.length} gewählten Gleise (sofern frei).`
                : 'Vorher Gleise wählen, um sie gleich zuzuordnen.'}
            </span>
          </label>
          <Button type="submit" size="small" variant="primary" icon="position">
            Anlegen
          </Button>
        </form>
      )}
      {content.locations.length === 0 ? (
        <EmptyState title="Noch keine Standorte">
          Standorte beschreiben, wo Wagen abgestellt, beladen oder übergeben werden. Ohne Standorte
          kann die Anlage nicht für Aufträge genutzt werden.
        </EmptyState>
      ) : (
        <ul className="locations-panel__list">
          {content.locations.map((location) => {
            const slots = content.slots.filter((slot) => slot.locationId === location.id);
            const portOptions = location.pieceIds.flatMap((pieceId) =>
              content.connections
                .filter(
                  (connection) =>
                    connection.a.pieceId === pieceId || connection.b.pieceId === pieceId,
                )
                .map((connection) =>
                  connection.a.pieceId === pieceId ? connection.a : connection.b,
                ),
            );
            const accessValue = location.accessPort
              ? `${location.accessPort.pieceId}:${location.accessPort.portId}`
              : '';
            return (
              <li key={location.id} className="location-editor">
                <div className="location-editor__head">
                  <input
                    className="input"
                    aria-label="Name des Standorts"
                    value={location.name}
                    maxLength={60}
                    disabled={readOnly}
                    onChange={(event) =>
                      onChange(updateLocation(content, location.id, { name: event.target.value }))
                    }
                  />
                  <Button size="small" variant="ghost" onClick={() => onSelect(location.pieceIds)}>
                    Zeigen
                  </Button>
                </div>
                <p className="small">
                  Gleise: {location.pieceIds.length ? location.pieceIds.join(', ') : 'keine'}
                </p>
                <LocationLength content={content} system={system} locationId={location.id} />
                {!readOnly && (
                  <>
                    <div className="button-row">
                      <Button
                        size="small"
                        disabled={selectedIds.length === 0}
                        onClick={() => onChange(assignPieces(content, location.id, selectedIds))}
                      >
                        Auswahl zuordnen
                      </Button>
                      <Button
                        size="small"
                        disabled={!selectedIds.some((id) => location.pieceIds.includes(id))}
                        onClick={() => onChange(unassignPieces(content, location.id, selectedIds))}
                      >
                        Auswahl entfernen
                      </Button>
                      <Button
                        size="small"
                        variant="danger"
                        onClick={() => onChange(removeLocation(content, location.id))}
                      >
                        Standort löschen
                      </Button>
                    </div>
                    <div className="location-editor__fields">
                      <label className="field">
                        <span className="field__label">Zufahrt</span>
                        <select
                          className="input"
                          value={accessValue}
                          onChange={(event) => {
                            const [pieceId = '', portId = ''] = event.target.value.split(':');
                            onChange(
                              updateLocation(content, location.id, {
                                accessPort: event.target.value ? { pieceId, portId } : null,
                              }),
                            );
                          }}
                        >
                          <option value="">nicht festgelegt</option>
                          {portOptions.map((port) => (
                            <option
                              key={`${port.pieceId}:${port.portId}`}
                              value={`${port.pieceId}:${port.portId}`}
                            >
                              {port.pieceId}/{port.portId}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span className="field__label">Funktion</span>
                        <select
                          className="input"
                          value={location.purpose ?? 'general'}
                          onChange={(event) => {
                            const value = event.target.value;
                            onChange(
                              setLocationPurpose(
                                content,
                                location.id,
                                value === 'siding' || value === 'engineShed' ? value : null,
                              ),
                            );
                          }}
                        >
                          {Object.entries(locationPurposeLabels).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span className="field__label">Kapazität (Hinweis)</span>
                        <input
                          type="number"
                          className="input"
                          min={0}
                          max={50}
                          value={location.capacityHint ?? ''}
                          onChange={(event) =>
                            onChange(
                              updateLocation(content, location.id, {
                                capacityHint:
                                  event.target.value === ''
                                    ? null
                                    : Math.max(
                                        0,
                                        Math.min(50, Math.round(Number(event.target.value))),
                                      ),
                              }),
                            )
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field__label">Grafik</span>
                        <select
                          className="input"
                          value={location.imageKey ?? ''}
                          onChange={(event) =>
                            onChange(
                              updateLocation(content, location.id, {
                                imageKey: event.target.value || null,
                              }),
                            )
                          }
                        >
                          <option value="">keine</option>
                          {locationImages.map((image) => (
                            <option key={image.key} value={image.key}>
                              {image.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </>
                )}
                <div className="location-editor__slots">
                  <span className="field__label">Stellplätze</span>
                  {slots.length === 0 ? (
                    <span className="small muted"> keine</span>
                  ) : (
                    <ol className="slot-list">
                      {slots.map((slot) => (
                        <li key={slot.id}>
                          {slot.role === 'locomotive' ? 'Lok' : 'Wagen'} bei {slot.offsetMm} mm
                          {!readOnly && (
                            <button
                              type="button"
                              className="link-btn"
                              aria-label={`Stellplatz ${slot.index} entfernen`}
                              onClick={() => onChange(removeSlot(content, slot.id))}
                            >
                              entfernen
                            </button>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                  {!readOnly && (
                    <SlotForm
                      onAdd={(role, offset) =>
                        onChange(addSlot(content, location.id, role, offset))
                      }
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SlotForm({ onAdd }: { onAdd: (role: SlotRole, offsetMm: number) => void }) {
  const [role, setRole] = useState<SlotRole>('wagon');
  const [offset, setOffset] = useState('0');
  return (
    <form
      className="slot-form"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(role, Number(offset) || 0);
      }}
    >
      <select
        className="input"
        aria-label="Art des Stellplatzes"
        value={role}
        onChange={(event) => setRole(event.target.value as SlotRole)}
      >
        <option value="wagon">Wagen</option>
        <option value="locomotive">Lok</option>
      </select>
      <input
        type="number"
        className="input"
        aria-label="Abstand von der Zufahrt in mm"
        min={0}
        max={5000}
        value={offset}
        onChange={(event) => setOffset(event.target.value)}
      />
      <span className="small muted">mm ab Zufahrt</span>
      <Button type="submit" size="small">
        Stellplatz
      </Button>
    </form>
  );
}

function LocationLength({
  content,
  system,
  locationId,
}: {
  content: LayoutContent;
  system: TrackSystem;
  locationId: string;
}) {
  const location = content.locations.find((entry) => entry.id === locationId);
  if (!location || location.pieceIds.length === 0) return null;
  const geometry = locationGeometry(content, system, location);
  return geometry.status === 'ok' ? (
    <p className="small">
      Nutzlänge <strong>{geometry.usableMm} mm</strong> ab Zufahrt · {farEndLabels[geometry.farEnd]}
    </p>
  ) : (
    <p className="small text-warn" role="note">
      {geometry.message}
    </p>
  );
}
