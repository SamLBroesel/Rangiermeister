// SVG-Zeichenfläche des Gleisplaneditors. Zeichnet ausschließlich, was die Domäne liefert
// (Mittellinien, Anschlüsse, Standorte); Änderungen meldet sie an den Editor zurück.
// Bedienung: Hintergrund ziehen = Ansicht verschieben, Mausrad bzw. zwei Finger = Zoom,
// Gleis ziehen = Gruppe verschieben (mit Einrasten), offenen Anschluss antippen = Ansatzpunkt wählen.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { locationColor } from '../../domain/track/locationColors';
import type { Bounds, Point } from '../../domain/geometry';
import {
  catalogItemOf,
  openPorts,
  pieceCenterlines,
  piecePorts,
} from '../../domain/track/placement';
import { isVerifiedGeometry, type TrackSystem } from '../../domain/track/catalog';
import { portKey, samePort, type LayoutContent, type PortRef } from '../../domain/track/layout';

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasLayers {
  grid: boolean;
  ports: boolean;
  ids: boolean;
  locations: boolean;
}

const minWidth = 150;
const maxWidth = 12000;

export function fitViewBox(
  bounds: Bounds | null,
  board: { width: number; height: number },
): ViewBox {
  const minX = Math.min(0, bounds?.minX ?? 0);
  const minY = Math.min(0, bounds?.minY ?? 0);
  const maxX = Math.max(board.width, bounds?.maxX ?? board.width);
  const maxY = Math.max(board.height, bounds?.maxY ?? board.height);
  const margin = Math.max(maxX - minX, maxY - minY) * 0.05;
  return {
    x: minX - margin,
    y: minY - margin,
    width: maxX - minX + 2 * margin,
    height: maxY - minY + 2 * margin,
  };
}

function toPath(points: readonly Point[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ');
}

export interface TrackCanvasProps {
  content: LayoutContent;
  system: TrackSystem;
  viewBox: ViewBox;
  onViewBoxChange: (viewBox: ViewBox) => void;
  layers: CanvasLayers;
  selectedIds: readonly string[];
  /** Hervorgehobene Stücke (z. B. aus einem Validierungseintrag). */
  highlightIds?: readonly string[];
  /** Hervorgehobene Anschlüsse (Fehlerstellen). */
  highlightPorts?: readonly PortRef[];
  /** Gewählter Ansatzpunkt für neue Gleise. */
  attachPort?: PortRef | null;
  /** Einrastziel während des Ziehens. */
  snapPort?: PortRef | null;
  readOnly?: boolean;
  label: string;
  onSelectPiece?: (pieceId: string | null, additive: boolean) => void;
  onSelectPort?: (port: PortRef) => void;
  /** Ziehen eines Gleisstücks: Verschiebung in mm seit Beginn. */
  onDragPiece?: (pieceId: string, dx: number, dy: number, phase: 'start' | 'move' | 'end') => void;
}

export function TrackCanvas({
  content,
  system,
  viewBox,
  onViewBoxChange,
  layers,
  selectedIds,
  highlightIds = [],
  highlightPorts = [],
  attachPort = null,
  snapPort = null,
  readOnly = false,
  label,
  onSelectPiece,
  onSelectPort,
  onDragPiece,
}: TrackCanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<
    | {
        kind: 'pan';
        start: Point;
        viewBox: ViewBox;
        moved: boolean;
        pieceId: string | null;
        additive: boolean;
      }
    | { kind: 'piece'; start: Point; pieceId: string; moved: boolean; additive: boolean }
    | { kind: 'pinch'; distance: number; viewBox: ViewBox }
    | null
  >(null);
  const [isPanning, setIsPanning] = useState(false);

  const toModel = useCallback(
    (clientX: number, clientY: number, box = viewBox): Point => {
      const svg = svgRef.current;
      const rect = svg?.getBoundingClientRect();
      if (!rect || rect.width === 0) return { x: box.x, y: box.y };
      const scale = Math.max(box.width / rect.width, box.height / rect.height);
      const offsetX = (rect.width * scale - box.width) / 2;
      const offsetY = (rect.height * scale - box.height) / 2;
      return {
        x: box.x - offsetX + (clientX - rect.left) * scale,
        y: box.y - offsetY + (clientY - rect.top) * scale,
      };
    },
    [viewBox],
  );

  const scaleOf = (box: ViewBox): number => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 1;
    return Math.max(box.width / rect.width, box.height / rect.height);
  };

  const zoomAt = useCallback(
    (factor: number, center: Point, box = viewBox) => {
      const width = Math.min(maxWidth, Math.max(minWidth, box.width * factor));
      const applied = width / box.width;
      onViewBoxChange({
        x: center.x - (center.x - box.x) * applied,
        y: center.y - (center.y - box.y) * applied,
        width,
        height: box.height * applied,
      });
    },
    [onViewBoxChange, viewBox],
  );

  // Die Seite soll beim Zoomen mit dem Mausrad nicht scrollen (passive Listener erlauben kein preventDefault).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const prevent = (event: globalThis.WheelEvent) => event.preventDefault();
    svg.addEventListener('wheel', prevent, { passive: false });
    return () => svg.removeEventListener('wheel', prevent);
  }, []);

  const handleWheel = (event: WheelEvent<SVGSVGElement>) => {
    zoomAt(event.deltaY > 0 ? 1.15 : 1 / 1.15, toModel(event.clientX, event.clientY));
  };

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (a && b)
        gesture.current = { kind: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y), viewBox };
      return;
    }
    const target = event.target as Element;
    const portId = target.closest('[data-port]')?.getAttribute('data-port');
    if (portId && onSelectPort) {
      const [pieceId = '', id = ''] = portId.split(':');
      onSelectPort({ pieceId, portId: id });
      gesture.current = null;
      return;
    }
    const pieceId = target.closest('[data-piece-id]')?.getAttribute('data-piece-id') ?? null;
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const start = { x: event.clientX, y: event.clientY };
    gesture.current =
      pieceId && !readOnly && onDragPiece
        ? { kind: 'piece', start, pieceId, moved: false, additive }
        : { kind: 'pan', start, viewBox, moved: false, pieceId, additive };
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const current = gesture.current;
    if (!current) return;
    if (current.kind === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(
        current.distance / Math.max(distance, 1),
        toModel((a.x + b.x) / 2, (a.y + b.y) / 2, current.viewBox),
        current.viewBox,
      );
      return;
    }
    const dx = event.clientX - current.start.x;
    const dy = event.clientY - current.start.y;
    if (!current.moved && Math.hypot(dx, dy) < 5) return;
    if (!current.moved) {
      current.moved = true;
      svgRef.current?.setPointerCapture(event.pointerId);
      if (current.kind === 'pan') setIsPanning(true);
      if (current.kind === 'piece') onDragPiece?.(current.pieceId, 0, 0, 'start');
    }
    if (current.kind === 'pan') {
      const scale = scaleOf(current.viewBox);
      onViewBoxChange({
        ...current.viewBox,
        x: current.viewBox.x - dx * scale,
        y: current.viewBox.y - dy * scale,
      });
    } else {
      const scale = scaleOf(viewBox);
      onDragPiece?.(current.pieceId, dx * scale, dy * scale, 'move');
    }
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const current = gesture.current;
    pointers.current.delete(event.pointerId);
    if (current?.kind === 'pinch') {
      if (pointers.current.size < 2) gesture.current = null;
      return;
    }
    gesture.current = null;
    setIsPanning(false);
    if (!current) return;
    if (current.kind === 'piece') {
      if (current.moved) {
        const scale = scaleOf(viewBox);
        onDragPiece?.(
          current.pieceId,
          (event.clientX - current.start.x) * scale,
          (event.clientY - current.start.y) * scale,
          'end',
        );
      } else {
        onSelectPiece?.(current.pieceId, current.additive);
      }
      return;
    }
    if (!current.moved) onSelectPiece?.(current.pieceId, current.additive);
  };

  const gridLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    const { width, height } = content.boardMm;
    for (let x = 0; x <= width; x += 50)
      lines.push({ x1: x, y1: 0, x2: x, y2: height, major: x % 250 === 0 });
    for (let y = 0; y <= height; y += 50)
      lines.push({ x1: 0, y1: y, x2: width, y2: y, major: y % 250 === 0 });
    return lines;
  }, [content.boardMm]);

  const pieces = useMemo(
    () =>
      content.pieces.map((piece) => {
        const item = catalogItemOf(piece, system);
        const lines = pieceCenterlines(piece, system);
        const status = !item
          ? 'unknown'
          : piece.derivedPorts
            ? 'hypothesis'
            : isVerifiedGeometry(item)
              ? 'nominal'
              : 'unknown';
        const points = lines.flat();
        const center = points.length
          ? {
              x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
              y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
            }
          : { x: piece.x, y: piece.y };
        return {
          piece,
          type: item?.type ?? 'unknown',
          d: lines.map(toPath).join(' '),
          status,
          center,
        };
      }),
    [content.pieces, system],
  );

  const open = useMemo(() => openPorts(content, system), [content, system]);
  const bufferEnds = useMemo(
    () =>
      content.pieces
        .flatMap((piece) => piecePorts(piece, system))
        .filter((port) => !port.connectable),
    [content.pieces, system],
  );

  const locationLabels = useMemo(
    () =>
      content.locations.flatMap((location, index) => {
        const members = pieces.filter((entry) => location.pieceIds.includes(entry.piece.id));
        if (!members.length) return [];
        const x = members.reduce((sum, entry) => sum + entry.center.x, 0) / members.length;
        const y = members.reduce((sum, entry) => sum + entry.center.y, 0) / members.length;
        return [
          {
            id: location.id,
            name: location.name || `Standort ${index + 1}`,
            x,
            y,
            color: locationColor(index),
          },
        ];
      }),
    [content.locations, pieces],
  );
  const accessArrows = useMemo(
    () =>
      content.locations.flatMap((location, index) => {
        const ref = location.accessPort;
        const piece = ref && content.pieces.find((candidate) => candidate.id === ref.pieceId);
        const port =
          ref &&
          piece &&
          piecePorts(piece, system).find((candidate) => candidate.ref.portId === ref.portId);
        return port
          ? [
              {
                id: location.id,
                x: port.x,
                y: port.y,
                headingDeg: port.headingDeg,
                color: locationColor(index),
              },
            ]
          : [];
      }),
    [content.locations, content.pieces, system],
  );
  const locationPieces = useMemo(
    () =>
      new Map(
        content.locations.flatMap((location, index) =>
          location.pieceIds.map((id) => [id, locationColor(index)] as const),
        ),
      ),
    [content.locations],
  );

  const fontSize = Math.max(14, viewBox.width / 80);
  const portRadius = Math.max(7, viewBox.width / 220);
  const selected = new Set(selectedIds);
  const highlighted = new Set(highlightIds);
  const highlightedPorts = new Set(highlightPorts.map(portKey));

  return (
    <svg
      ref={svgRef}
      className={`trackplan${isPanning ? ' is-panning' : ''}${readOnly ? ' is-readonly' : ''}`}
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <rect
        className="trackplan__board"
        x={0}
        y={0}
        width={content.boardMm.width}
        height={content.boardMm.height}
        rx={6}
      />
      {layers.grid && (
        <g className="trackplan__grid" aria-hidden="true">
          {gridLines.map((line, index) => (
            <line key={index} {...line} className={line.major ? 'is-major' : undefined} />
          ))}
        </g>
      )}
      <text
        className="trackplan__board-label"
        x={8}
        y={content.boardMm.height - 10}
        fontSize={fontSize}
      >
        Grundfläche {content.boardMm.width} × {content.boardMm.height} mm
      </text>

      <g className="trackplan__pieces">
        {pieces.map(({ piece, type, d, status }) => (
          <g
            key={piece.id}
            data-piece-id={piece.id}
            style={
              layers.locations && locationPieces.has(piece.id)
                ? ({ '--loc-color': locationPieces.get(piece.id) } as CSSProperties)
                : undefined
            }
            className={[
              'trackplan__piece',
              `trackplan__piece--${status}`,
              `trackplan__piece--${type}`,
              selected.has(piece.id) ? 'is-selected' : '',
              highlighted.has(piece.id) ? 'is-highlighted' : '',
              layers.locations && locationPieces.has(piece.id) ? 'is-location' : '',
            ].join(' ')}
          >
            <path className="trackplan__hit" d={d} />
            <path className="trackplan__bed" d={d} />
            <path className="trackplan__rail" d={d} />
          </g>
        ))}
      </g>

      {layers.ports && (
        <g className="trackplan__markers">
          {bufferEnds.map((port) => (
            <circle
              key={portKey(port.ref)}
              className="trackplan__buffer-end"
              cx={port.x}
              cy={port.y}
              r={portRadius * 0.8}
              aria-hidden="true"
            />
          ))}
          {open.map((port) => {
            const key = portKey(port.ref);
            const isAttach = attachPort ? samePort(attachPort, port.ref) : false;
            const isSnap = snapPort ? samePort(snapPort, port.ref) : false;
            return (
              <circle
                key={key}
                data-port={readOnly ? undefined : key}
                className={`trackplan__open-end${isAttach ? ' is-attach' : ''}${isSnap ? ' is-snap' : ''}${highlightedPorts.has(key) ? ' is-highlighted' : ''}`}
                cx={port.x}
                cy={port.y}
                r={isAttach || isSnap ? portRadius * 1.6 : portRadius}
              >
                <title>{`Offener Anschluss ${port.ref.pieceId}/${port.ref.portId}`}</title>
              </circle>
            );
          })}
          {highlightPorts
            .filter((ref) => !open.some((port) => samePort(port.ref, ref)))
            .map((ref) => {
              const piece = content.pieces.find((candidate) => candidate.id === ref.pieceId);
              const port =
                piece &&
                piecePorts(piece, system).find((candidate) => candidate.ref.portId === ref.portId);
              return port ? (
                <circle
                  key={`h-${portKey(ref)}`}
                  className="trackplan__gap is-highlighted"
                  cx={port.x}
                  cy={port.y}
                  r={portRadius * 2}
                  aria-hidden="true"
                />
              ) : null;
            })}
        </g>
      )}

      {layers.ids && (
        <g className="trackplan__labels" aria-hidden="true">
          {pieces.map(({ piece, center }) => (
            <text
              key={piece.id}
              x={center.x}
              y={center.y - 16}
              fontSize={fontSize * 0.75}
              textAnchor="middle"
            >
              {piece.id}
            </text>
          ))}
        </g>
      )}

      {layers.locations && (
        <g className="trackplan__access" aria-hidden="true">
          {accessArrows.map((arrow) => {
            const len = portRadius * 7;
            const head = portRadius * 2.2;
            // Lokales Koordinatensystem: x zeigt vom Anschluss nach außen; Pfeilspitze am Anschluss.
            return (
              <g
                key={arrow.id}
                transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.headingDeg})`}
                style={{ color: arrow.color }}
              >
                <path
                  className="trackplan__access-arrow"
                  d={`M ${len} 0 L ${head} 0 M ${head * 1.1} ${-head * 0.6} L 0 0 L ${head * 1.1} ${head * 0.6} Z`}
                />
              </g>
            );
          })}
        </g>
      )}

      {layers.locations && (
        <g className="trackplan__locations" aria-hidden="true">
          {locationLabels.map((entry) => {
            const width = entry.name.length * fontSize * 0.6 + fontSize;
            return (
              <g key={entry.id} transform={`translate(${entry.x} ${entry.y + 26})`}>
                <rect
                  style={{ fill: entry.color }}
                  x={-width / 2}
                  y={-fontSize * 0.8}
                  width={width}
                  height={fontSize * 1.5}
                  rx={fontSize * 0.4}
                />
                <text fontSize={fontSize * 0.9} textAnchor="middle" y={fontSize * 0.3}>
                  {entry.name}
                </text>
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}

/** Statische Miniatur einer Anlage (Anlagenliste). */
export function TrackThumbnail({
  content,
  system,
}: {
  content: LayoutContent;
  system: TrackSystem;
}) {
  const box = fitViewBox(null, content.boardMm);
  return (
    <svg
      className="trackplan-thumb"
      viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <rect
        className="trackplan-thumb__board"
        x={0}
        y={0}
        width={content.boardMm.width}
        height={content.boardMm.height}
        rx={8}
      />
      {content.pieces.map((piece) => (
        <path
          key={piece.id}
          className={`trackplan-thumb__track${piece.derivedPorts ? ' trackplan-thumb__track--hypothesis' : ''}`}
          d={pieceCenterlines(piece, system).map(toPath).join(' ')}
        />
      ))}
    </svg>
  );
}
