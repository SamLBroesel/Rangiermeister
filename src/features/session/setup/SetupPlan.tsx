// Aufstellplan: grafischer Gleisplan mit allen Positionen. Wird überall verwendet, wo eine
// Aufstellung zu sehen ist (Aufstellen, Betriebstag, Zustand erfassen/bestätigen).
// - nur Anzeige: weder onAdd/onRemove noch onMove
// - Aufstellen: leere Position = graues Rechteck mit grünem Plus, belegte = Fahrzeugbild mit rotem
//   Kreuz rechts oben (entfernen)
// - Verschieben (onMove): Fahrzeug ziehen und auf einer anderen Position ablegen; belegtes Ziel =
//   Tausch. Maus und Stift ziehen sofort. Am Touchscreen beginnt das Ziehen erst nach kurzem
//   Halten (longPressMs), damit Wischen die Seite scrollt; das gezogene Fahrzeug schwebt über dem
//   Finger. Alternativ Fahrzeug antippen bzw. mit Enter wählen, dann Ziel (Leiste mit Abbrechen).
// Darunter dieselben Positionen je Standort als Liste (SetupSlotList).
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button } from '../../../ui/components';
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
  disabledLocationIds?: readonly string[];
  onAdd?: (slot: SlotRef) => void;
  onRemove?: (slot: SlotRef) => void;
  onMove?: (from: SlotRef, to: SlotRef) => void;
  label?: string;
}

const slotWidthMm = 46;
const dragThresholdPx = 6;
/** Touch: so lange halten, bis das Ziehen beginnt; vorher scrollt Wischen die Seite. */
const longPressMs = 300;
/** Touch: Abstand zwischen Fingerstelle und Unterkante des gezogenen Fahrzeugs (Bildschirmpixel). */
const touchGapPx = 24;

function vehicleLabel(vehicle: SessionVehicle | undefined, id: string) {
  return vehicle ? vehicle.name : id;
}

function onActivate(handler: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      handler();
    }
  };
}

const sameSlot = (a: SlotRef | null, b: SlotRef) =>
  !!a && a.locationId === b.locationId && a.index === b.index;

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

interface Drag {
  from: SlotRef;
  pointerId: number;
  startX: number;
  startY: number;
  /** Ziehen läuft (Geist sichtbar). */
  active: boolean;
  /** Touch: erst nach dem Halten freigegeben. */
  touch: boolean;
  armed: boolean;
}

function slotAt(clientX: number, clientY: number): SlotRef | null {
  const element = document.elementFromPoint(clientX, clientY)?.closest('[data-slot-location]');
  if (!element) return null;
  const locationId = element.getAttribute('data-slot-location');
  const index = Number(element.getAttribute('data-slot-index'));
  return locationId && Number.isInteger(index) ? { locationId, index } : null;
}

export function SetupPlan(props: PlanProps) {
  const {
    content,
    system,
    grid,
    maxLengthMm,
    vehicles,
    disabledLocationIds = [],
    onAdd,
    onRemove,
    onMove,
    label = 'Aufstellplan der Anlage',
  } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [selected, setSelected] = useState<SlotRef | null>(null);
  const [ghost, setGhost] = useState<{
    x: number;
    y: number;
    vehicleId: string;
    from: SlotRef;
  } | null>(null);
  const [hover, setHover] = useState<SlotRef | null>(null);
  const pressTimer = useRef<number | undefined>(undefined);
  const clearPress = () => {
    window.clearTimeout(pressTimer.current);
    pressTimer.current = undefined;
  };

  // Während des Ziehens am Touchscreen darf die Seite nicht scrollen (nicht passiver Listener,
  // React-Handler sind passiv).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !onMove) return;
    const stop = (event: TouchEvent) => {
      if (drag.current?.armed) event.preventDefault();
    };
    svg.addEventListener('touchmove', stop, { passive: false });
    return () => {
      svg.removeEventListener('touchmove', stop);
      clearPress();
    };
  }, [onMove]);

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
  const vehicleAt = (slot: SlotRef) =>
    grid.find((location) => location.locationId === slot.locationId)?.slots[slot.index] ?? null;
  const toSvg = (clientX: number, clientY: number) => {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  };

  const move = (from: SlotRef, to: SlotRef) => {
    setSelected(null);
    if (!sameSlot(from, to)) onMove?.(from, to);
  };
  /** Antippen/Enter: wählen, abwählen oder das gewählte Fahrzeug hierher setzen. */
  const activate = (slot: SlotRef) => {
    if (selected) move(selected, slot);
    else if (vehicleAt(slot)) setSelected(slot);
    else onAdd?.(slot);
  };

  /**
   * Touch: Versatz der Fahrzeugmitte über dem Finger. Die Unterkante liegt touchGapPx über der
   * Fingerstelle; die halbe Fahrzeughöhe folgt aus dem aktuellen Maßstab des Plans, damit der
   * Abstand auf kleinem und großem Bildschirm gleich wirkt.
   */
  const touchLift = () => {
    const scale = Math.abs(svgRef.current?.getScreenCTM()?.d ?? 1);
    return (slotWidthMm / 2) * scale + touchGapPx;
  };

  /** Geist und Zielposition an die Zeigerstelle (Touch: über dem Finger). */
  const showGhost = (current: Drag, clientX: number, clientY: number) => {
    const vehicleId = vehicleAt(current.from);
    if (!vehicleId) return;
    const y = current.touch ? clientY - touchLift() : clientY;
    setGhost({ ...toSvg(clientX, y), vehicleId, from: current.from });
    setHover(slotAt(clientX, y));
  };

  const onPointerDown = (event: PointerEvent, slot: SlotRef) => {
    if (!onMove || event.button !== 0) return;
    const vehicleId = vehicleAt(slot);
    if (!vehicleId) return;
    const touch = event.pointerType === 'touch';
    const current: Drag = {
      from: slot,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      touch,
      armed: !touch,
    };
    drag.current = current;
    if (!touch) {
      svgRef.current?.setPointerCapture(event.pointerId);
      return;
    }
    clearPress();
    const { clientX, clientY } = event;
    pressTimer.current = window.setTimeout(() => {
      if (drag.current !== current) return;
      current.armed = true;
      current.active = true;
      navigator.vibrate?.(15);
      showGhost(current, clientX, clientY);
    }, longPressMs);
  };
  const onPointerMove = (event: PointerEvent) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - current.startX, event.clientY - current.startY);
    if (!current.armed) {
      // Touch vor Ablauf des Haltens bewegt: Das ist Scrollen, kein Ziehen.
      if (moved >= dragThresholdPx) {
        clearPress();
        drag.current = null;
      }
      return;
    }
    if (!current.active && moved < dragThresholdPx) return;
    current.active = true;
    showGhost(current, event.clientX, event.clientY);
  };
  const endDrag = (event: PointerEvent, cancelled: boolean) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    clearPress();
    drag.current = null;
    setGhost(null);
    setHover(null);
    if (svgRef.current?.hasPointerCapture(event.pointerId))
      svgRef.current.releasePointerCapture(event.pointerId);
    if (cancelled) return;
    // Touch gehalten, aber nicht bewegt: wie Antippen (wählen bzw. als Ziel setzen).
    const moved = Math.hypot(event.clientX - current.startX, event.clientY - current.startY);
    if (current.touch && moved < dragThresholdPx) {
      activate(current.from);
      return;
    }
    if (current.active) {
      const target = slotAt(
        event.clientX,
        current.touch ? event.clientY - touchLift() : event.clientY,
      );
      if (target) move(current.from, target);
    } else {
      activate(current.from);
    }
  };

  const ghostVehicle = ghost ? vehicles.get(ghost.vehicleId) : undefined;
  const ghostLength = maxLengthMm * 0.9;
  const selectedName = selected ? vehicleLabel(vehicles.get(vehicleAt(selected) ?? ''), '') : '';
  const editable = !!onMove || !!onAdd || !!onRemove;
  return (
    <div
      className={`setup-plan${ghost ? ' is-dragging' : ''}`}
      data-hint-ignore={onMove ? '' : undefined}
    >
      <svg
        ref={svgRef}
        className="setup-plan__svg"
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label={label}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endDrag(event, false)}
        onPointerCancel={(event) => endDrag(event, true)}
        onContextMenu={(event) => {
          // Langes Drücken am Touchscreen öffnet sonst das Kontextmenü.
          if (onMove) event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && selected) setSelected(null);
        }}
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
                const name = vehicleId ? vehicleLabel(vehicle, vehicleId) : '';
                const isSelected = sameSlot(selected, ref);
                const isTarget = (!!selected && !isSelected) || sameSlot(hover, ref);
                const isSource = sameSlot(ghost?.from ?? null, ref);
                // Lesbar halten: Bild nie kopfüber, Kreuz immer rechts oben.
                const angle =
                  slot.angleDeg > 90
                    ? slot.angleDeg - 180
                    : slot.angleDeg < -90
                      ? slot.angleDeg + 180
                      : slot.angleDeg;
                const movable = !!onMove && (!!vehicleId || !!selected);
                const slotLabel = selected
                  ? isSelected
                    ? `${name} auf ${position} ist gewählt, erneut wählen hebt die Wahl auf`
                    : `${selectedName} auf ${position} setzen${vehicleId ? ` (Tausch mit ${name})` : ''}`
                  : `${name} auf ${position} verschieben`;
                return (
                  <g
                    key={index}
                    className={[
                      'setup-plan__position',
                      onMove && vehicleId ? 'is-movable' : '',
                      isSelected ? 'is-selected' : '',
                      isTarget ? 'is-target' : '',
                      isSource ? 'is-source' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    transform={`translate(${slot.point.x} ${slot.point.y}) rotate(${angle})`}
                    data-slot-location={location.locationId}
                    data-slot-index={index}
                    {...(movable
                      ? {
                          role: 'button',
                          tabIndex: 0,
                          'aria-label': slotLabel,
                          'aria-pressed': isSelected,
                          onKeyDown: onActivate(() => activate(ref)),
                        }
                      : {})}
                    onPointerDown={(event) => onPointerDown(event, ref)}
                    onClick={() => {
                      // Leere Position als Ziel des gewählten Fahrzeugs (belegte über Pointer).
                      if (!vehicleId && selected) activate(ref);
                    }}
                  >
                    <rect
                      className={`setup-plan__slot${vehicleId ? ' is-filled' : ''}`}
                      x={-length / 2}
                      y={-slotWidthMm / 2}
                      width={length}
                      height={slotWidthMm}
                      rx={6}
                    />
                    {vehicleId && vehicle && (
                      <SvgVehicle vehicle={vehicle} width={length - 6} height={slotWidthMm - 6} />
                    )}
                    {vehicleId && !editable && <title>{`${name}, ${position}`}</title>}
                    {vehicleId && onRemove && !selected && (
                      <g
                        className="setup-plan__remove"
                        role="button"
                        tabIndex={0}
                        aria-label={`${name} von ${position} entfernen`}
                        transform={`translate(${length / 2 - 4} ${-slotWidthMm / 2 + 4})`}
                        onPointerDown={(event) => event.stopPropagation()}
                        onPointerUp={(event) => event.stopPropagation()}
                        onClick={() => onRemove(ref)}
                        onKeyDown={onActivate(() => onRemove(ref))}
                      >
                        <circle r={15} />
                        <path d="M-6 -6 L6 6 M6 -6 L-6 6" />
                      </g>
                    )}
                    {!vehicleId && !disabled && onAdd && !selected && (
                      <g
                        className="setup-plan__add"
                        role="button"
                        tabIndex={0}
                        aria-label={`Fahrzeug auf ${position} stellen`}
                        onPointerDown={(event) => event.stopPropagation()}
                        onPointerUp={(event) => event.stopPropagation()}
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
        {ghost && ghostVehicle && (
          <g
            className="setup-plan__ghost"
            transform={`translate(${ghost.x} ${ghost.y})`}
            aria-hidden="true"
          >
            <rect
              x={-ghostLength / 2}
              y={-slotWidthMm / 2}
              width={ghostLength}
              height={slotWidthMm}
              rx={6}
            />
            <SvgVehicle vehicle={ghostVehicle} width={ghostLength - 6} height={slotWidthMm - 6} />
          </g>
        )}
      </svg>
      {onMove && (
        <div className={`setup-plan__hint small${selected ? ' is-active' : ''}`} aria-live="polite">
          <span>
            {selected
              ? `${selectedName} gewählt: Zielposition antippen (belegt = Tausch).`
              : 'Fahrzeug auf eine andere Position ziehen (am Touchscreen kurz halten, dann ziehen); auf einer belegten Position tauschen beide. Oder Fahrzeug antippen, dann Ziel.'}
          </span>
          {selected && (
            <Button size="small" variant="ghost" onClick={() => setSelected(null)}>
              Abbrechen
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Dieselben Positionen als Liste je Standort (Position 1 = an der Zufahrt). */
export function SetupSlotList(
  props: Omit<PlanProps, 'content' | 'system' | 'maxLengthMm' | 'onMove' | 'label'>,
) {
  const { grid, vehicles, disabledLocationIds = [], onAdd, onRemove } = props;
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
                        {onRemove && (
                          <button
                            type="button"
                            className="setup-slot__remove"
                            aria-label={`${vehicleLabel(vehicle, vehicleId)} von ${position} entfernen`}
                            onClick={() => onRemove({ locationId: location.locationId, index })}
                          >
                            ×
                          </button>
                        )}
                      </>
                    ) : onAdd ? (
                      <button
                        type="button"
                        className="setup-slot__add"
                        disabled={disabled}
                        aria-label={`Fahrzeug auf ${position} stellen`}
                        onClick={() => onAdd({ locationId: location.locationId, index })}
                      >
                        +
                      </button>
                    ) : (
                      <span className="setup-slot__empty small muted">frei</span>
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
