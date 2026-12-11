import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { CONNECTION_TOLERANCE_MM, toSvgPath, type Point, type TrackPlanPreview } from './geometry';

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasLayers {
  grid: boolean;
  connections: boolean;
  labels: boolean;
}

export function contentBounds(
  preview: TrackPlanPreview,
  board: { width: number; height: number },
  margin = 60,
): ViewBox {
  let minX = 0;
  let minY = 0;
  let maxX = board.width;
  let maxY = board.height;
  for (const piece of preview.pieces) {
    for (const path of piece.paths) {
      for (const point of path) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    }
  }
  return {
    x: minX - margin,
    y: minY - margin,
    width: maxX - minX + 2 * margin,
    height: maxY - minY + 2 * margin,
  };
}

function pieceCenter(paths: Point[][]): Point | null {
  const points = paths.flat();
  if (points.length === 0) return null;
  const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

const MIN_WIDTH = 150;
const MAX_WIDTH = 6000;

export function TrackPlanCanvas({
  preview,
  board,
  viewBox,
  onViewBoxChange,
  selectedId,
  onSelect,
  layers,
  locationLabels,
  highlightGaps,
  label,
}: {
  preview: TrackPlanPreview;
  board: { width: number; height: number };
  viewBox: ViewBox;
  onViewBoxChange: (viewBox: ViewBox) => void;
  selectedId: string | null;
  onSelect: (pieceId: string | null) => void;
  layers: CanvasLayers;
  locationLabels: Record<string, string>;
  highlightGaps: boolean;
  label: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{ x: number; y: number; viewBox: ViewBox; moved: boolean } | null>(null);
  const pinchStart = useRef<{ distance: number; viewBox: ViewBox } | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const toModel = useCallback(
    (clientX: number, clientY: number, box = viewBox): Point => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return { x: box.x, y: box.y };
      // preserveAspectRatio="xMidYMid meet": gleichmäßige Skalierung mit zentriertem Inhalt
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

  const zoomAt = useCallback(
    (factor: number, center: Point, box = viewBox) => {
      const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, box.width * factor));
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

  const handleWheel = (event: WheelEvent<SVGSVGElement>) => {
    zoomAt(event.deltaY > 0 ? 1.15 : 1 / 1.15, toModel(event.clientX, event.clientY));
  };

  // Seite soll beim Zoomen mit dem Mausrad nicht scrollen (passive Listener lassen preventDefault nicht zu).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const prevent = (event: globalThis.WheelEvent) => event.preventDefault();
    svg.addEventListener('wheel', prevent, { passive: false });
    return () => svg.removeEventListener('wheel', prevent);
  }, []);

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      dragStart.current = { x: event.clientX, y: event.clientY, viewBox, moved: false };
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (a && b) pinchStart.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), viewBox };
      dragStart.current = null;
    }
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinchStart.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const start = pinchStart.current;
      zoomAt(
        start.distance / Math.max(distance, 1),
        toModel((a.x + b.x) / 2, (a.y + b.y) / 2, start.viewBox),
        start.viewBox,
      );
      return;
    }
    const start = dragStart.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    if (!start.moved) {
      start.moved = true;
      setIsPanning(true);
      svgRef.current?.setPointerCapture(event.pointerId);
    }
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = Math.max(start.viewBox.width / rect.width, start.viewBox.height / rect.height);
    onViewBoxChange({
      ...start.viewBox,
      x: start.viewBox.x - dx * scale,
      y: start.viewBox.y - dy * scale,
    });
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const start = dragStart.current;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
    if (start && !start.moved) {
      const target = (event.target as Element).closest('[data-piece-id]');
      onSelect(target?.getAttribute('data-piece-id') ?? null);
    }
    dragStart.current = null;
    setIsPanning(false);
  };

  const gridLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    for (let x = 0; x <= board.width; x += 50)
      lines.push({ x1: x, y1: 0, x2: x, y2: board.height, major: x % 250 === 0 });
    for (let y = 0; y <= board.height; y += 50)
      lines.push({ x1: 0, y1: y, x2: board.width, y2: y, major: y % 250 === 0 });
    return lines;
  }, [board]);

  const gaps = preview.checks.filter(
    (check) => check.gapMm === null || check.gapMm > CONNECTION_TOLERANCE_MM,
  );
  const fontSize = Math.max(14, viewBox.width / 80);

  return (
    <svg
      ref={svgRef}
      className={`trackplan${isPanning ? ' is-panning' : ''}`}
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
        width={board.width}
        height={board.height}
        rx={6}
      />
      {layers.grid && (
        <g className="trackplan__grid" aria-hidden="true">
          {gridLines.map((line, index) => (
            <line key={index} {...line} className={line.major ? 'is-major' : undefined} />
          ))}
        </g>
      )}
      <text className="trackplan__board-label" x={8} y={board.height - 10} fontSize={fontSize}>
        Grundfläche {board.width} × {board.height} mm
      </text>

      <g className="trackplan__pieces">
        {preview.pieces.map((piece) => {
          const d = piece.paths.map(toSvgPath).join(' ');
          const selected = piece.id === selectedId;
          return (
            <g
              key={piece.id}
              data-piece-id={piece.id}
              className={`trackplan__piece trackplan__piece--${piece.displayStatus}${selected ? ' is-selected' : ''} trackplan__piece--${piece.type}`}
            >
              <path className="trackplan__hit" d={d} />
              <path className="trackplan__bed" d={d} />
              <path className="trackplan__rail" d={d} />
            </g>
          );
        })}
      </g>

      {layers.connections && (
        <g className="trackplan__markers" aria-hidden="true">
          {preview.openEnds.map((end) =>
            end.position ? (
              <circle
                key={`end-${end.pieceId}`}
                className="trackplan__open-end"
                cx={end.position.x}
                cy={end.position.y}
                r={7}
              />
            ) : null,
          )}
          {gaps.map((check, index) =>
            check.midpoint ? (
              <circle
                key={`gap-${index}`}
                className={`trackplan__gap${check.gapMm === null ? ' is-unknown' : ''}${highlightGaps ? ' is-highlighted' : ''}`}
                cx={check.midpoint.x}
                cy={check.midpoint.y}
                r={14}
              />
            ) : null,
          )}
        </g>
      )}

      {layers.labels && (
        <g className="trackplan__labels" aria-hidden="true">
          {preview.pieces.map((piece) => {
            const center = pieceCenter(piece.paths) ?? piece.anchor;
            return (
              <text
                key={piece.id}
                x={center.x}
                y={center.y - 12}
                fontSize={fontSize * 0.8}
                textAnchor="middle"
              >
                {piece.id}
              </text>
            );
          })}
        </g>
      )}

      <g className="trackplan__locations">
        {Object.entries(locationLabels).map(([pieceId, name]) => {
          const piece = preview.pieces.find((p) => p.id === pieceId);
          const center = piece ? pieceCenter(piece.paths) : null;
          if (!center) return null;
          const width = name.length * fontSize * 0.6 + 16;
          return (
            <g key={pieceId} transform={`translate(${center.x} ${center.y + 24})`}>
              <rect x={-width / 2} y={-fontSize} width={width} height={fontSize * 1.5} rx={6} />
              <text textAnchor="middle" fontSize={fontSize} y={fontSize * 0.15}>
                {name}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** Statische Miniatur des vorläufigen Gleisplans, z. B. für Anlagenkarten. */
export function TrackPlanThumbnail({
  preview,
  board,
}: {
  preview: TrackPlanPreview;
  board: { width: number; height: number };
}) {
  const box = contentBounds(preview, board, 40);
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
        width={board.width}
        height={board.height}
        rx={8}
      />
      {preview.pieces.map((piece) => (
        <path
          key={piece.id}
          className={`trackplan-thumb__track trackplan-thumb__track--${piece.displayStatus}`}
          d={piece.paths.map(toSvgPath).join(' ')}
        />
      ))}
    </svg>
  );
}
