import { useState, type CSSProperties } from 'react';
import type { LayoutContent } from '../../domain/track/layout';
import { locationColor } from '../../domain/track/locationColors';
import {
  addLocation,
  assignPieces,
  locationAllows,
  removeLocation,
  setLocationPurpose,
  unassignPieces,
  updateLocation,
} from '../../domain/track/locations';
import type { TrackSystem } from '../../domain/track/catalog';
import { accessOptions, farEndLabels, locationGeometry } from '../../domain/track/locationGeometry';
import { locationImages } from '../../ui/assets';
import { Button, EmptyState } from '../../ui/components';

/**
 * Standorte (Lade-, Abstell- und Lokgleise) mit Zufahrt, Kapazitätshinweis und erlaubten Fahrzeugarten.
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
  // Standardmäßig sind alle Standorte eingeklappt; geöffnete IDs werden hier gemerkt.
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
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
          {content.locations.map((location, index) => {
            const isOpen = openIds.has(location.id);
            const allows = locationAllows(content, location);
            const portOptions = accessOptions(content, system, location);
            const accessValue = location.accessPort
              ? `${location.accessPort.pieceId}:${location.accessPort.portId}`
              : '';
            // Eine veraltete Zufahrt (nicht mehr möglich) bleibt sichtbar, damit sie korrigiert wird.
            const accessStale =
              accessValue !== '' &&
              !portOptions.some((port) => `${port.ref.pieceId}:${port.ref.portId}` === accessValue);
            return (
              <li
                key={location.id}
                className="location-editor"
                style={{ '--loc-color': locationColor(index) } as CSSProperties}
              >
                <div className="location-editor__head">
                  <button
                    type="button"
                    className="btn btn--ghost btn--small location-editor__toggle"
                    aria-expanded={isOpen}
                    aria-label={`${location.name || 'Standort'} ${isOpen ? 'zuklappen' : 'aufklappen'}`}
                    onClick={() => toggle(location.id)}
                  >
                    {isOpen ? '▾' : '▸'}
                  </button>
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
                {isOpen && (
                  <div className="location-editor__body">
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
                            onClick={() =>
                              onChange(assignPieces(content, location.id, selectedIds))
                            }
                          >
                            Auswahl zuordnen
                          </Button>
                          <Button
                            size="small"
                            disabled={!selectedIds.some((id) => location.pieceIds.includes(id))}
                            onClick={() =>
                              onChange(unassignPieces(content, location.id, selectedIds))
                            }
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
                              {accessStale && (
                                <option value={accessValue}>
                                  {accessValue} (nicht mehr möglich)
                                </option>
                              )}
                              {portOptions.map((port) => (
                                <option
                                  key={`${port.ref.pieceId}:${port.ref.portId}`}
                                  value={`${port.ref.pieceId}:${port.ref.portId}`}
                                >
                                  {port.ref.pieceId}/{port.ref.portId}
                                  {port.outsidePieceId
                                    ? ` – von Gleis ${port.outsidePieceId}`
                                    : ' – offenes Ende'}
                                </option>
                              ))}
                            </select>
                            <span className="field__hint">
                              {portOptions.length === 0
                                ? 'Keine Zufahrt möglich: Gleise wählen, die mit der übrigen Anlage verbunden sind.'
                                : 'Nur Anschlüsse, die nach außen zeigen. Der Pfeil im Plan zeigt die Einfahrt.'}
                            </span>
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
                    <fieldset className="location-editor__allow" disabled={readOnly}>
                      <legend className="field__label">Erlaubt auf diesem Gleis / Funktion</legend>
                      <div className="location-editor__options">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={allows.wagons}
                            onChange={(event) =>
                              onChange(
                                updateLocation(content, location.id, {
                                  allowWagons: event.target.checked,
                                  allowLocomotives: allows.locomotives,
                                }),
                              )
                            }
                          />{' '}
                          Wagen
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={allows.locomotives}
                            onChange={(event) =>
                              onChange(
                                updateLocation(content, location.id, {
                                  allowLocomotives: event.target.checked,
                                  allowWagons: allows.wagons,
                                }),
                              )
                            }
                          />{' '}
                          Loks
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={location.transferTrack === true}
                            onChange={(event) =>
                              onChange(
                                updateLocation(content, location.id, {
                                  transferTrack: event.target.checked,
                                }),
                              )
                            }
                          />{' '}
                          Übergabegleis
                          <span className="location-editor__hint small muted">
                            Hier kommen Wagen an und werden abgeholt (Ereignisse).
                          </span>
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={location.purpose === 'engineShed'}
                            onChange={(event) =>
                              onChange(
                                setLocationPurpose(
                                  content,
                                  location.id,
                                  event.target.checked ? 'engineShed' : null,
                                ),
                              )
                            }
                          />{' '}
                          Lokschuppen
                          <span className="location-editor__hint small muted">
                            Ziel bei Ölverlust, Lokschaden und Inspektion.
                          </span>
                        </label>
                      </div>
                    </fieldset>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
