// Aufstellplan: grafischer Gleisplan mit allen Positionen. Leere Position = graues Rechteck mit
// grünem Plus (Fahrzeug von Hand wählen), belegte Position = Fahrzeugbild mit rotem Kreuz rechts
// oben (entfernen). Darunter dieselben Positionen je Standort als Liste (Telefon, Tastatur).
import type { KeyboardEvent } from 'react';
import { planGeometryFor } from './planCache';
import type { SessionVehicle } from '../../../domain/session/session';
import { slotCenters } from '../../../domain/setup/planGeometry';
import type { SetupGrid } from '../../../domain/setup/positions';
import type { TrackSystem } from '../../../domain/track/catalog';
import type { LayoutContent } from '../../../domain/track/layout';
import { contentBounds, pieceCenterlines } from '../../../domain/track/placement';
import { useImageUrl, VehicleImage } from '../../../ui/VehicleImage';

export interface SlotRef {
  locationId: string;
  index: number;
}

interface PlanProps {
  content: LayoutContent;
  system: TrackSystem;
  grid: SetupGrid;
  maxLengthMm: number;
  vehicles: ReadonlyMap<string, SessionVehicle>;
  disabledLocationIds: readonly string[];
  onAdd: (slot: SlotRef) => void;
  onRemove: (slot: SlotRef) => void;
}

const slotWidthMm = 46;

function vehicleLabel(vehicle: SessionVehicle | undefined, id: string) {
  return vehicle ? `${vehicle.name} ${vehicle.number}`.trim() : id;
}

function onActivate(handler: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handler();
    }
  };
}

function SvgVehicle({
  vehicle,
  width,
  height,
}: {
  vehicle: SessionVehicle;
  width: number;
  height: number;
}) {
  const url = useImageUrl(vehicle.image);
  if (!url) {
    return (
      <text className="setup-plan__initial" x={0} y={height * 0.18} textAnchor="middle">
        {vehicle.kind === 'locomotive' ? 'Lok' : 'W'}
      </text>
    );
  }
  return (
    <image
      href={url}
      x={-width / 2}
      y={-height / 2}
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid meet"
    />
  );
}

export function SetupPlan(props: PlanProps) {
  const { content, system, grid, maxLengthMm, vehicles, disabledLocationIds, onAdd, onRemove } =
    props;
  // Auf die Gleise zoomen (nicht die ganze Grundplatte), mit Rand für die Positionen.
  const bounds = contentBounds(content, system) ?? {
    minX: 0,
    minY: 0,
    maxX: content.boardMm.width,
    maxY: content.boardMm.height,
  };
  const margin = 70;
  const box = {
    x: bounds.minX - margin,
    y: bounds.minY - margin,
    width: Math.max(bounds.maxX - bounds.minX + 2 * margin, 400),
    height: Math.max(bounds.maxY - bounds.minY + 2 * margin, 160),
  };
  const paths = planGeometryFor(content, system);
  return (
    <div className="setup-plan">
      <svg
        className="setup-plan__svg"
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="Aufstellplan der Anlage"
      >
        <rect
          className="setup-plan__board"
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
        />
        {content.pieces.map((piece) => (
          <path
            key={piece.id}
            className="setup-plan__track"
            d={pieceCenterlines(piece, system)
              .map((line) => line.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '))
              .join(' ')}
          />
        ))}
        {grid.map((location) => {
          const path = paths.get(location.locationId);
          if (!path) return null;
          const disabled = disabledLocationIds.includes(location.locationId);
          return (
            <g
              key={location.locationId}
              className={`setup-plan__location${disabled ? ' is-disabled' : ''}`}
            >
              {slotCenters(path, location, maxLengthMm).map((slot, index) => {
                const vehicleId = location.slots[index] ?? null;
                const vehicle = vehicleId ? vehicles.get(vehicleId) : undefined;
                const length = slot.lengthMm * 0.9;
                const ref = { locationId: location.locationId, index };
                const position = `Position ${index + 1} auf ${location.name}`;
                // Lesbar halten: Bild nie kopfüber, Kreuz immer rechts oben.
                const angle =
                  slot.angleDeg > 90
                    ? slot.angleDeg - 180
                    : slot.angleDeg < -90
                      ? slot.angleDeg + 180
                      : slot.angleDeg;
                return (
                  <g
                    key={index}
                    transform={`translate(${slot.point.x} ${slot.point.y}) rotate(${angle})`}
                  >
                    <rect
                      className={`setup-plan__slot${vehicleId ? ' is-filled' : ''}`}
                      x={-length / 2}
                      y={-slotWidthMm / 2}
                      width={length}
                      height={slotWidthMm}
                      rx={6}
                    />
                    {vehicleId ? (
                      <>
                        {vehicle && (
                          <SvgVehicle
                            vehicle={vehicle}
                            width={length - 6}
                            height={slotWidthMm - 6}
                          />
                        )}
                        <g
                          className="setup-plan__remove"
                          role="button"
                          tabIndex={0}
                          aria-label={`${vehicleLabel(vehicle, vehicleId)} von ${position} entfernen`}
                          transform={`translate(${length / 2 - 4} ${-slotWidthMm / 2 + 4})`}
                          onClick={() => onRemove(ref)}
                          onKeyDown={onActivate(() => onRemove(ref))}
                        >
                          <circle r={15} />
                          <path d="M-6 -6 L6 6 M6 -6 L-6 6" />
                        </g>
                      </>
                    ) : disabled ? null : (
                      <g
                        className="setup-plan__add"
                        role="button"
                        tabIndex={0}
                        aria-label={`Fahrzeug auf ${position} stellen`}
                        onClick={() => onAdd(ref)}
                        onKeyDown={onActivate(() => onAdd(ref))}
                      >
                        <circle r={17} />
                        <path d="M-8 0 H8 M0 -8 V8" />
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Dieselben Positionen als Liste je Standort (Position 1 = an der Zufahrt). */
export function SetupSlotList(props: Omit<PlanProps, 'content' | 'system' | 'maxLengthMm'>) {
  const { grid, vehicles, disabledLocationIds, onAdd, onRemove } = props;
  return (
    <div className="setup-slots">
      {grid.map((location) => {
        const disabled = disabledLocationIds.includes(location.locationId);
        return (
          <section
            key={location.locationId}
            className={`setup-slots__location${disabled ? ' is-disabled' : ''}`}
            aria-label={`Positionen ${location.name}`}
          >
            <h4 className="setup-slots__name">
              {location.name}
              {disabled && <span className="small muted"> · nicht verwendet</span>}
            </h4>
            <ol className="setup-slots__list">
              {location.slots.map((vehicleId, index) => {
                const vehicle = vehicleId ? vehicles.get(vehicleId) : undefined;
                const position = `Position ${index + 1} auf ${location.name}`;
                return (
                  <li key={index} className={`setup-slot${vehicleId ? ' is-filled' : ''}`}>
                    <span className="setup-slot__pos" aria-hidden="true">
                      {index + 1}
                    </span>
                    {vehicleId ? (
                      <>
                        {vehicle && <VehicleImage image={vehicle.image} alt="" />}
                        <span className="setup-slot__name">{vehicleLabel(vehicle, vehicleId)}</span>
                        <button
                          type="button"
                          className="setup-slot__remove"
                          aria-label={`${vehicleLabel(vehicle, vehicleId)} von ${position} entfernen`}
                          onClick={() => onRemove({ locationId: location.locationId, index })}
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="setup-slot__add"
                        disabled={disabled}
                        aria-label={`Fahrzeug auf ${position} stellen`}
                        onClick={() => onAdd({ locationId: location.locationId, index })}
                      >
                        +
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
