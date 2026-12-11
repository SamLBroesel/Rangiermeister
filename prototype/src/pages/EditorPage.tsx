import { useMemo, useState } from 'react';
import { useDemo } from '../app/DemoContext';
import { PageHeader } from '../components/AppShell';
import { Badge, Button, DemoTag, Field, Icon, Notice, Segmented } from '../components/ui';
import { demoLayout, timesaverLayout, trackCatalog, trackIconUrl } from '../data/repository';
import { buildTrackPlanPreview, CONNECTION_TOLERANCE_MM } from '../trackplan/geometry';
import {
  contentBounds,
  TrackPlanCanvas,
  type CanvasLayers,
  type ViewBox,
} from '../trackplan/TrackPlanCanvas';
import type { IconName } from '../assets';

type Tool = 'select' | 'track' | 'turnout' | 'buffer' | 'location' | 'slot';

const tools: { id: Tool; label: string; icon: IconName }[] = [
  { id: 'select', label: 'Auswahl', icon: 'position' },
  { id: 'track', label: 'Gleis', icon: 'edit' },
  { id: 'turnout', label: 'Weiche', icon: 'switch' },
  { id: 'buffer', label: 'Prellbock', icon: 'close' },
  { id: 'location', label: 'Standort', icon: 'location' },
  { id: 'slot', label: 'Stellplatz', icon: 'wagon' },
];

const typeLabels: Record<string, string> = {
  straight: 'Gerade',
  curve: 'Bogen',
  turnout: 'Weiche',
  curvedTurnout: 'Bogenweiche',
  doubleSlip: 'DKW',
  crossing: 'Kreuzung',
  buffer: 'Prellbock',
  transition: 'Übergang',
  turntable: 'Drehscheibe',
  transfer: 'Schiebebühne',
};

const statusLabels: Record<string, string> = {
  nominal: 'Nenngeometrie',
  derived: 'abgeleitet',
  review: 'in Prüfung',
};

export function EditorPage() {
  const { notify } = useDemo();
  const preview = useMemo(() => buildTrackPlanPreview(timesaverLayout, trackCatalog.items), []);
  const initialView = useMemo(() => contentBounds(preview, timesaverLayout.boardMm), [preview]);
  const [viewBox, setViewBox] = useState<ViewBox>(initialView);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [layers, setLayers] = useState<CanvasLayers>({
    grid: true,
    connections: true,
    labels: false,
  });
  const [highlightGaps, setHighlightGaps] = useState(false);
  const [paletteFilter, setPaletteFilter] = useState<'used' | 'all'>('used');
  const [view, setView] = useState<'canvas' | 'list'>('canvas');
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [undoStack, setUndoStack] = useState<Record<string, string>[]>([]);
  const [redoStack, setRedoStack] = useState<Record<string, string>[]>([]);
  const [locationChoice, setLocationChoice] = useState(demoLayout.locations[0]?.name ?? '');

  const selected = preview.pieces.find((piece) => piece.id === selectedId) ?? null;
  const selectedItem = selected
    ? trackCatalog.items.find((i) => i.articleNumber === selected.articleNumber)
    : undefined;
  const usedArticles = new Set(timesaverLayout.pieces.map((p) => p.articleNumber));
  const paletteItems = trackCatalog.items.filter(
    (item) => paletteFilter === 'all' || usedArticles.has(item.articleNumber),
  );
  const { summary } = preview;
  const outsideBoard =
    initialView.x + 60 < 0 ||
    initialView.y + 60 < 0 ||
    initialView.x + initialView.width - 60 > timesaverLayout.boardMm.width ||
    initialView.y + initialView.height - 60 > timesaverLayout.boardMm.height;

  const selectedConnections = selected
    ? preview.checks.filter(
        (c) => c.connection.from.pieceId === selected.id || c.connection.to.pieceId === selected.id,
      )
    : [];

  const applyLabels = (next: Record<string, string>) => {
    setUndoStack((stack) => [...stack, labels]);
    setRedoStack([]);
    setLabels(next);
  };

  const handleSelect = (pieceId: string | null) => {
    if (tool === 'select' || !pieceId) {
      setSelectedId(pieceId);
      return;
    }
    if (tool === 'location') {
      applyLabels({ ...labels, [pieceId]: locationChoice });
      setSelectedId(pieceId);
      notify(
        `Standort „${locationChoice}“ vorläufig an ${pieceId} markiert (nur Demo, nicht gespeichert).`,
      );
      return;
    }
    const toolLabel = tools.find((t) => t.id === tool)?.label;
    notify(`Werkzeug „${toolLabel}“: Einfügen und Einrasten folgen in Phase 1.`);
  };

  const zoom = (factor: number) =>
    setViewBox((box) => {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      return {
        x: cx - (box.width * factor) / 2,
        y: cy - (box.height * factor) / 2,
        width: box.width * factor,
        height: box.height * factor,
      };
    });

  return (
    <>
      <PageHeader
        kicker="Anlagen · Beispielanlage (schreibgeschützt)"
        title="Gleisplaneditor"
        description={`${timesaverLayout.name} · Märklin C-Gleis · ${summary.pieceCount} Gleiselemente`}
        actions={
          <>
            <DemoTag>Vorläufige Darstellung</DemoTag>
            <Segmented<'canvas' | 'list'>
              label="Darstellung"
              value={view}
              onChange={setView}
              options={[
                { value: 'canvas', label: 'Plan' },
                { value: 'list', label: 'Liste' },
              ]}
            />
          </>
        }
      />

      <Notice tone="warning" title="Vorläufige Geometrie – keine Solverfreigabe">
        Platzierung aus Rohankern der GLP-Datei mit Katalog-Nenngeometrie, ohne Korrektur oder
        Einrasten. Abweichende Anschlüsse sind markiert; die DKW wird nur als Hypothese gestrichelt
        gezeigt. Die Importdaten bleiben unverändert. Prüfung der Koordinatentransformation in Phase
        1.
      </Notice>

      <div className="editor">
        <div className="editor__toolbar" role="toolbar" aria-label="Werkzeuge">
          <div className="editor__tools">
            {tools.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tool-btn${tool === t.id ? ' is-active' : ''}`}
                aria-pressed={tool === t.id}
                onClick={() => setTool(t.id)}
                title={t.label}
              >
                <Icon name={t.icon} size={18} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
          <div className="editor__tools">
            <button
              type="button"
              className="tool-btn"
              onClick={() => {
                const prev = undoStack.at(-1);
                if (!prev) return;
                setRedoStack((s) => [...s, labels]);
                setUndoStack((s) => s.slice(0, -1));
                setLabels(prev);
              }}
              disabled={undoStack.length === 0}
              title="Rückgängig"
            >
              <Icon name="undo" size={18} />
              <span>Rückgängig</span>
            </button>
            <button
              type="button"
              className="tool-btn tool-btn--mirror"
              onClick={() => {
                const next = redoStack.at(-1);
                if (!next) return;
                setUndoStack((s) => [...s, labels]);
                setRedoStack((s) => s.slice(0, -1));
                setLabels(next);
              }}
              disabled={redoStack.length === 0}
              title="Wiederholen"
            >
              <Icon name="undo" size={18} />
              <span>Wiederholen</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => zoom(1 / 1.3)}
              aria-label="Vergrößern"
            >
              <span className="tool-btn__glyph">+</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => zoom(1.3)}
              aria-label="Verkleinern"
            >
              <span className="tool-btn__glyph">−</span>
            </button>
            <button type="button" className="tool-btn" onClick={() => setViewBox(initialView)}>
              <span>Einpassen</span>
            </button>
          </div>
          <div className="editor__layers">
            <label>
              <input
                type="checkbox"
                checked={layers.grid}
                onChange={(e) => setLayers({ ...layers, grid: e.target.checked })}
              />{' '}
              Raster
            </label>
            <label>
              <input
                type="checkbox"
                checked={layers.connections}
                onChange={(e) => setLayers({ ...layers, connections: e.target.checked })}
              />{' '}
              Anschlüsse
            </label>
            <label>
              <input
                type="checkbox"
                checked={layers.labels}
                onChange={(e) => setLayers({ ...layers, labels: e.target.checked })}
              />{' '}
              IDs
            </label>
          </div>
        </div>

        {tool === 'location' && (
          <div className="editor__tool-options">
            <Field label="Standort zum Markieren">
              {(id) => (
                <select
                  id={id}
                  className="input"
                  value={locationChoice}
                  onChange={(e) => setLocationChoice(e.target.value)}
                >
                  {demoLayout.locations.map((l) => (
                    <option key={l.id}>{l.name}</option>
                  ))}
                </select>
              )}
            </Field>
            <p className="small muted">
              Gleisstück antippen. Die Zuordnung ist ein Bedienbeispiel; für den Timesaver sind noch
              keine Standorte festgelegt.
            </p>
          </div>
        )}

        <div className="editor__body">
          <aside className="editor__palette" aria-label="Gleisbibliothek">
            <div className="editor__palette-head">
              <h2>Bibliothek</h2>
              <Segmented<'used' | 'all'>
                label="Bibliotheksfilter"
                value={paletteFilter}
                onChange={setPaletteFilter}
                options={[
                  { value: 'used', label: 'Verwendet' },
                  { value: 'all', label: `Alle ${trackCatalog.items.length}` },
                ]}
              />
            </div>
            <ul className="palette">
              {paletteItems.map((item) => {
                const icon = trackIconUrl(item);
                return (
                  <li key={item.articleNumber}>
                    <button
                      type="button"
                      className="palette__item"
                      onClick={() =>
                        notify(
                          `${item.articleNumber} ${item.name}: Einfügen per Ziehen folgt in Phase 1.`,
                        )
                      }
                      title={item.note || item.name}
                    >
                      {icon && <img src={icon} alt="" className="palette__icon" />}
                      <span className="palette__text">
                        <strong>{item.articleNumber}</strong>
                        <span className="small">{item.name}</span>
                      </span>
                      {!item.solverEnabled && (
                        <span className="palette__flag" title="Nicht für Solver freigegeben">
                          !
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <div className="editor__canvas">
            {view === 'canvas' ? (
              <TrackPlanCanvas
                preview={preview}
                board={timesaverLayout.boardMm}
                viewBox={viewBox}
                onViewBoxChange={setViewBox}
                selectedId={selectedId}
                onSelect={handleSelect}
                layers={layers}
                locationLabels={labels}
                highlightGaps={highlightGaps}
                label={`Vorläufiger Gleisplan ${timesaverLayout.name}`}
              />
            ) : (
              <div className="piece-table-wrap">
                <table className="piece-table">
                  <thead>
                    <tr>
                      <th scope="col">ID</th>
                      <th scope="col">Artikel</th>
                      <th scope="col">Bezeichnung</th>
                      <th scope="col">Geometrie</th>
                      <th scope="col">Anschlüsse</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.pieces.map((piece) => {
                      const checks = preview.checks.filter(
                        (c) =>
                          c.connection.from.pieceId === piece.id ||
                          c.connection.to.pieceId === piece.id,
                      );
                      const bad = checks.filter(
                        (c) => c.gapMm === null || c.gapMm > CONNECTION_TOLERANCE_MM,
                      ).length;
                      return (
                        <tr
                          key={piece.id}
                          className={piece.id === selectedId ? 'is-selected' : undefined}
                        >
                          <td>
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => setSelectedId(piece.id)}
                            >
                              {piece.id}
                            </button>
                          </td>
                          <td>{piece.articleNumber}</td>
                          <td>{piece.name}</td>
                          <td>{statusLabels[piece.geometryStatus] ?? piece.geometryStatus}</td>
                          <td>
                            {checks.length - bad}/{checks.length} passend
                            {bad > 0 && <span className="text-negative"> · {bad} prüfen</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <aside className="editor__inspector" aria-label="Eigenschaften">
            <h2>Inspector</h2>
            {selected ? (
              <dl className="props">
                <dt>Element</dt>
                <dd>{selected.id}</dd>
                <dt>Artikel</dt>
                <dd>
                  {selected.articleNumber} · {selected.name}
                </dd>
                <dt>Typ</dt>
                <dd>{typeLabels[selected.type] ?? selected.type}</dd>
                <dt>Länge</dt>
                <dd>
                  {selectedItem?.lengthMm
                    ? `${selectedItem.lengthMm.toLocaleString('de-DE')} mm (nominal)`
                    : '–'}
                </dd>
                {selectedItem?.radiusMm && (
                  <>
                    <dt>Radius / Winkel</dt>
                    <dd>
                      {selectedItem.radiusMm.toLocaleString('de-DE')} mm /{' '}
                      {selectedItem.angleDeg?.toLocaleString('de-DE')}°
                    </dd>
                  </>
                )}
                <dt>Geometrie</dt>
                <dd>
                  <Badge kind={selected.geometryStatus === 'nominal' ? 'positive' : 'negative'}>
                    {statusLabels[selected.geometryStatus] ?? selected.geometryStatus}
                  </Badge>
                </dd>
                <dt>Solver</dt>
                <dd>
                  <Badge kind="negative" icon="negative">
                    Gesperrt (Anlage nicht freigegeben)
                  </Badge>
                </dd>
                <dt>Anschlüsse</dt>
                <dd>
                  <ul className="props__list">
                    {selectedConnections.map((check, index) => {
                      const other =
                        check.connection.from.pieceId === selected.id
                          ? check.connection.to
                          : check.connection.from;
                      const ok = check.gapMm !== null && check.gapMm <= CONNECTION_TOLERANCE_MM;
                      return (
                        <li key={index} className={ok ? '' : 'text-negative'}>
                          {ok ? '✓' : '⚠'} {other.pieceId}{' '}
                          {check.gapMm === null
                            ? '(Geometrie unbekannt)'
                            : ok
                              ? ''
                              : `(Abstand ${check.gapMm.toFixed(1)} mm)`}
                        </li>
                      );
                    })}
                    {preview.openEnds.some((e) => e.pieceId === selected.id) && (
                      <li>Offenes Ende (Prellbock)</li>
                    )}
                  </ul>
                </dd>
                <dt>Freihaltebereich</dt>
                <dd>
                  <input
                    className="input input--small"
                    type="number"
                    defaultValue={0}
                    min={0}
                    aria-label="Freihaltebereich in mm"
                  />{' '}
                  mm <DemoTag>Demo</DemoTag>
                </dd>
                {labels[selected.id] && (
                  <>
                    <dt>Standort</dt>
                    <dd>
                      {labels[selected.id]} <DemoTag>Entwurf</DemoTag>
                    </dd>
                  </>
                )}
                {selectedItem?.note && (
                  <>
                    <dt>Katalognotiz</dt>
                    <dd className="small">{selectedItem.note}</dd>
                  </>
                )}
              </dl>
            ) : (
              <p className="small muted">
                Gleisstück im Plan oder in der Liste antippen. Ziehen verschiebt die Ansicht,
                Mausrad bzw. zwei Finger zoomen.
              </p>
            )}
          </aside>
        </div>

        <div className="validation-bar" role="status">
          <span className="validation-bar__item is-ok">
            <Icon name="check" size={16} /> {summary.matchingConnections} Anschlüsse passen
          </span>
          <button
            type="button"
            className={`validation-bar__item is-error${highlightGaps ? ' is-active' : ''}`}
            onClick={() => setHighlightGaps(!highlightGaps)}
            aria-pressed={highlightGaps}
          >
            <Icon name="negative" size={16} /> {summary.deviatingConnections} Abweichungen &gt;{' '}
            {CONNECTION_TOLERANCE_MM} mm
          </button>
          <span className="validation-bar__item is-warn">
            <Icon name="help" size={16} /> {summary.unknownConnections} unbekannt (DKW in Prüfung)
          </span>
          <span className="validation-bar__item">
            <Icon name="position" size={16} /> {summary.openEndCount} offene Enden (Prellböcke)
          </span>
          {outsideBoard && (
            <span className="validation-bar__item is-warn">
              <Icon name="negative" size={16} /> Gleise ragen über die Grundfläche
            </span>
          )}
          <span className="validation-bar__item is-error">
            <Icon name="close" size={16} /> Freigabe gesperrt
          </span>
        </div>
      </div>

      <div className="button-row editor__actions">
        <Button icon="check" disabled title="Erst bei gültigem Graph">
          Anlage freigeben
        </Button>
        <Button
          icon="export"
          onClick={() =>
            notify('Beispielanlagen sind schreibgeschützt. Kopie anlegen unter „Anlagen“.')
          }
        >
          Als Entwurf speichern
        </Button>
      </div>
    </>
  );
}
