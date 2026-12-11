import { useCallback, useEffect, useMemo, useState } from 'react';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import type { TrackSystem } from '../../domain/track/catalog';
import {
  contentOf,
  type Layout,
  type LayoutContent,
  type PortRef,
} from '../../domain/track/layout';
import {
  addPiece,
  contentBounds,
  detachPieces,
  openPorts,
  piecePorts,
  reattachPiece,
  removePieces,
  rotatePieces,
  movePieces,
} from '../../domain/track/placement';
import type { ValidationIssue } from '../../domain/track/validation';
import { findExampleLayout, type ExampleLayout } from '../../library/exampleLayouts';
import { findTrackSystem } from '../../library/trackSystems';
import { repository } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, Dialog, EmptyState, Notice, Segmented, Toggle } from '../../ui/components';
import { Inspector } from './Inspector';
import { LocationsPanel } from './LocationsPanel';
import { Palette } from './Palette';
import { PieceList } from './PieceList';
import { fitViewBox, TrackCanvas, type CanvasLayers, type ViewBox } from './TrackCanvas';
import { groupOf, useEditor, type SaveState } from './useEditor';
import { ValidationPanel } from './ValidationPanel';

const saveLabels: Record<SaveState, string> = {
  saved: 'Gespeichert',
  pending: 'Änderungen …',
  saving: 'Speichert …',
  error: 'Speichern fehlgeschlagen',
  conflict: 'In anderem Fenster geändert – bitte neu laden',
};

type SideTab = 'piece' | 'locations' | 'check' | 'list';

export function EditorRoute({ layoutId }: { layoutId: string }) {
  // Nur einmal laden: Der Editor hält den Inhalt selbst und speichert mit Revisionsprüfung.
  const [state, setState] = useState<{ id: string; layout: Layout | null | undefined }>({
    id: layoutId,
    layout: undefined,
  });
  useEffect(() => {
    let cancelled = false;
    repository
      .getLayout(layoutId)
      .then((layout) => !cancelled && setState({ id: layoutId, layout: layout ?? null }))
      .catch((error: unknown) => {
        notifyError(error);
        if (!cancelled) setState({ id: layoutId, layout: null });
      });
    return () => {
      cancelled = true;
    };
  }, [layoutId]);
  const layout = state.id === layoutId ? state.layout : undefined;
  if (layout === undefined) return <p className="muted">Lädt …</p>;
  if (layout === null) {
    return (
      <EmptyState
        title="Anlage nicht gefunden"
        action={<Button onClick={() => navigate({ name: 'layouts' })}>Zu den Anlagen</Button>}
      >
        Die Anlage wurde gelöscht oder existiert auf diesem Gerät nicht.
      </EmptyState>
    );
  }
  const system = findTrackSystem(layout.trackSystemId);
  if (!system)
    return (
      <Notice tone="warning">Gleissystem „{layout.trackSystemId}“ ist nicht verfügbar.</Notice>
    );
  return <Editor key={layout.id} layout={layout} example={null} system={system} />;
}

export function ExampleRoute({ exampleId }: { exampleId: string }) {
  const example = findExampleLayout(exampleId);
  const system = example && findTrackSystem(example.trackSystemId);
  if (!example || !system) return <EmptyState title="Beispielanlage nicht gefunden" />;
  return <Editor key={example.id} layout={null} example={example} system={system} />;
}

function Editor({
  layout,
  example,
  system,
}: {
  layout: Layout | null;
  example: ExampleLayout | null;
  system: TrackSystem;
}) {
  const readOnly = layout === null;
  const initial: LayoutContent = useMemo(
    () => (layout ? contentOf(layout) : (example?.content as LayoutContent)),
    [layout, example],
  );
  const editor = useEditor(layout, initial, system, readOnly);
  const { content, displayed, commit, selectedIds, setSelectedIds, attachPort, setAttachPort } =
    editor;
  const [viewBox, setViewBox] = useState<ViewBox>(() =>
    fitViewBox(contentBounds(initial, system), initial.boardMm),
  );
  const [layers, setLayers] = useState<CanvasLayers>({
    grid: true,
    ports: true,
    ids: false,
    locations: true,
  });
  const [tab, setTab] = useState<SideTab>('piece');
  const [issue, setIssue] = useState<ValidationIssue | null>(null);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [copying, setCopying] = useState(false);

  // Gewählter Ansatzpunkt verfällt, wenn er belegt oder entfernt wurde.
  const open = useMemo(() => openPorts(content, system), [content, system]);
  useEffect(() => {
    if (
      attachPort &&
      !open.some(
        (port) => port.ref.pieceId === attachPort.pieceId && port.ref.portId === attachPort.portId,
      )
    ) {
      setAttachPort(null);
    }
  }, [attachPort, open, setAttachPort]);

  const selection = useMemo(
    () => selectedIds.filter((id) => content.pieces.some((piece) => piece.id === id)),
    [content.pieces, selectedIds],
  );

  const center = useCallback(
    () => ({
      x: Math.round(viewBox.x + viewBox.width / 2),
      y: Math.round(viewBox.y + viewBox.height / 2),
    }),
    [viewBox],
  );

  const add = (articleNumber: string) => {
    try {
      const result = attachPort
        ? addPiece(content, system, articleNumber, { attachTo: attachPort })
        : addPiece(content, system, articleNumber, { pose: { ...center(), rotationDeg: 0 } });
      commit(result.content);
      setSelectedIds([result.pieceId]);
      // Weiterbauen: der nächste freie Anschluss des neuen Stücks wird Ansatzpunkt.
      const piece = result.content.pieces.find((candidate) => candidate.id === result.pieceId);
      const linked = new Set(
        result.content.connections.flatMap((c) => [
          `${c.a.pieceId}:${c.a.portId}`,
          `${c.b.pieceId}:${c.b.portId}`,
        ]),
      );
      const next =
        piece &&
        piecePorts(piece, system).find(
          (port) => port.connectable && !linked.has(`${piece.id}:${port.ref.portId}`),
        );
      setAttachPort(next ? next.ref : null);
    } catch (error) {
      notifyError(error);
    }
  };

  const pivotOf = (ids: readonly string[]) => {
    const pieces = content.pieces.filter((piece) => ids.includes(piece.id));
    const ports = pieces.flatMap((piece) => piecePorts(piece, system));
    if (!ports.length) return center();
    return {
      x: ports.reduce((s, p) => s + p.x, 0) / ports.length,
      y: ports.reduce((s, p) => s + p.y, 0) / ports.length,
    };
  };

  const rotate = (deltaDeg: number) => {
    const group = groupOf(content, selection);
    commit(rotatePieces(content, group, pivotOf(selection), deltaDeg));
  };
  const nudge = (dx: number, dy: number) =>
    commit(movePieces(content, groupOf(content, selection), dx, dy));
  const remove = () => {
    commit(removePieces(content, selection));
    setSelectedIds([]);
  };

  // Tastaturbedienung (außerhalb von Eingabefeldern).
  useEffect(() => {
    if (readOnly) return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('input, select, textarea, dialog')) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) editor.redo();
        else editor.undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        editor.redo();
        return;
      }
      if (!selection.length) return;
      const step = event.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const move = moves[event.key];
      if (move) {
        event.preventDefault();
        nudge(move[0], move[1]);
      } else if (event.key === 'r' || event.key === 'R') {
        rotate(event.shiftKey ? -15 : 15);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        remove();
      } else if (event.key === 'Escape') {
        setSelectedIds([]);
        setAttachPort(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  const selectPiece = (pieceId: string | null, additive: boolean) => {
    if (!pieceId) {
      setSelectedIds([]);
      return;
    }
    setTab((current) =>
      current === 'check' || current === 'list'
        ? current
        : current === 'locations'
          ? 'locations'
          : 'piece',
    );
    setSelectedIds(
      additive
        ? selection.includes(pieceId)
          ? selection.filter((id) => id !== pieceId)
          : [...selection, pieceId]
        : [pieceId],
    );
  };

  const pickIssue = (picked: ValidationIssue | null) => {
    setIssue(picked);
    if (picked?.pieceIds.length) setSelectedIds(picked.pieceIds);
  };

  const copyExample = async () => {
    if (!example) return;
    setCopying(true);
    try {
      const copy = await repository.createLayout(
        { ...example.content, name: `${example.content.name} (Kopie)` },
        example.trackSystemId,
        { kind: 'copy', sourceId: example.id, sourceName: example.content.name },
      );
      notify('Eigene Kopie angelegt. Die Beispielanlage bleibt unverändert.');
      navigate({ name: 'editor', layoutId: copy.id });
    } catch (error) {
      notifyError(error);
    } finally {
      setCopying(false);
    }
  };

  const errors = editor.validation.issues.filter((entry) => entry.severity === 'error').length;
  const single = selection.length === 1 ? selection[0] : undefined;
  const canReattach = single ? reattachPiece(content, system, single) !== null : false;
  const attachLabel = readOnly
    ? 'Beispielanlagen sind schreibgeschützt.'
    : attachPort
      ? `Ansatzpunkt: ${attachPort.pieceId}/${attachPort.portId}. Gleis antippen zum Ansetzen.`
      : 'Kein Ansatzpunkt: neue Gleise erscheinen in der Bildmitte.';

  return (
    <div className="editor-page">
      <PageHeader
        kicker={readOnly ? 'Beispielanlage · schreibgeschützt' : 'Gleisplaneditor'}
        title={content.name}
        description={
          <>
            {system.label} · {content.pieces.length} Gleise · Grundfläche {content.boardMm.width} ×{' '}
            {content.boardMm.height} mm{' '}
            {!readOnly &&
              (editor.status === 'released' ? (
                <Badge kind="positive" icon="check">
                  Freigegeben
                </Badge>
              ) : (
                <Badge kind="neutral">Entwurf</Badge>
              ))}
          </>
        }
        actions={
          readOnly ? (
            <Button
              variant="primary"
              icon="edit"
              onClick={() => void copyExample()}
              disabled={copying}
            >
              Als eigene Anlage kopieren
            </Button>
          ) : (
            <>
              <span className={`save-state save-state--${editor.saveState}`} role="status">
                {saveLabels[editor.saveState]}
              </span>
              <Button
                icon="undo"
                onClick={editor.undo}
                disabled={!editor.canUndo}
                title="Rückgängig (Strg+Z)"
              >
                Rückgängig
              </Button>
              <Button onClick={editor.redo} disabled={!editor.canRedo} title="Wiederholen (Strg+Y)">
                Wiederholen
              </Button>
              <Button
                variant="primary"
                icon="check"
                disabled={
                  errors > 0 || editor.status === 'released' || editor.saveState !== 'saved'
                }
                title={errors > 0 ? 'Erst alle Fehler beheben' : undefined}
                onClick={() => setConfirmRelease(true)}
              >
                Freigeben
              </Button>
            </>
          )
        }
      />

      {readOnly && example && (
        <Notice title="Herkunft und Prüfstand">
          {example.description} Geprüft: {example.report.checkedConnections} Verbindungen, größte
          Abweichung {example.report.maxGapMm.toFixed(2)} mm /{' '}
          {example.report.maxAngleDeg.toFixed(2)}°.{' '}
          {example.report.hypothesisPieceIds.length > 0 &&
            `Gleis ${example.report.hypothesisPieceIds.join(', ')} hat keine bestätigte Geometrie; die Anlage ist deshalb nicht für Aufträge freigebbar.`}
        </Notice>
      )}

      <div className={`editor${readOnly ? ' editor--readonly' : ''}`}>
        {!readOnly && (
          <Palette system={system} disabled={readOnly} attachLabel={attachLabel} onAdd={add} />
        )}
        <div className="editor__canvas">
          <div className="editor__toolbar" role="toolbar" aria-label="Ansicht">
            <Button
              size="small"
              onClick={() =>
                setViewBox(fitViewBox(contentBounds(content, system), content.boardMm))
              }
            >
              Einpassen
            </Button>
            <Button
              size="small"
              ariaLabel="Vergrößern"
              onClick={() => setViewBox(zoom(viewBox, 1 / 1.3))}
            >
              +
            </Button>
            <Button
              size="small"
              ariaLabel="Verkleinern"
              onClick={() => setViewBox(zoom(viewBox, 1.3))}
            >
              −
            </Button>
            <Toggle
              label="Raster"
              checked={layers.grid}
              onChange={(grid) => setLayers({ ...layers, grid })}
            />
            <Toggle
              label="Anschlüsse"
              checked={layers.ports}
              onChange={(ports) => setLayers({ ...layers, ports })}
            />
            <Toggle
              label="Nummern"
              checked={layers.ids}
              onChange={(ids) => setLayers({ ...layers, ids })}
            />
            <Toggle
              label="Standorte"
              checked={layers.locations}
              onChange={(locations) => setLayers({ ...layers, locations })}
            />
          </div>
          <TrackCanvas
            content={displayed}
            system={system}
            viewBox={viewBox}
            onViewBoxChange={setViewBox}
            layers={layers}
            selectedIds={selection}
            highlightIds={issue?.pieceIds ?? []}
            highlightPorts={issue?.ports ?? []}
            attachPort={attachPort}
            snapPort={editor.drag?.snap?.target.ref ?? null}
            readOnly={readOnly}
            label={`Gleisplan ${content.name} mit ${content.pieces.length} Gleisen. Alternative Bedienung über die Gleisliste.`}
            onSelectPiece={selectPiece}
            onSelectPort={(port: PortRef) => {
              setAttachPort(port);
              setSelectedIds([port.pieceId]);
            }}
            onDragPiece={editor.dragPiece}
          />
          {editor.drag?.snap && (
            <p className="editor__snap" role="status">
              Rastet ein an {editor.drag.snap.target.ref.pieceId}/
              {editor.drag.snap.target.ref.portId}
            </p>
          )}
        </div>
        <div className="editor__side">
          <Segmented<SideTab>
            label="Seitenleiste"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'piece', label: 'Gleis' },
              { value: 'locations', label: 'Standorte' },
              { value: 'check', label: errors ? `Prüfung (${errors})` : 'Prüfung' },
              { value: 'list', label: 'Liste' },
            ]}
          />
          {tab === 'piece' && (
            <Inspector
              content={content}
              system={system}
              selectedIds={selection}
              attachPort={attachPort}
              readOnly={readOnly}
              canReattach={canReattach}
              actions={{
                rotate,
                reattach: () => {
                  const next = single ? reattachPiece(content, system, single) : null;
                  if (next) commit(next);
                },
                detach: () => commit(detachPieces(content, selection)),
                remove,
                setClearance: (value) =>
                  commit({
                    ...content,
                    pieces: content.pieces.map((piece) =>
                      selection.includes(piece.id) ? { ...piece, clearanceMm: value } : piece,
                    ),
                  }),
                chooseAttach: setAttachPort,
                select: (pieceId) => setSelectedIds([pieceId]),
              }}
            />
          )}
          {tab === 'locations' && (
            <LocationsPanel
              content={content}
              system={system}
              selectedIds={selection}
              readOnly={readOnly}
              onChange={commit}
              onSelect={setSelectedIds}
            />
          )}
          {tab === 'check' && (
            <ValidationPanel validation={editor.validation} active={issue} onPick={pickIssue} />
          )}
          {tab === 'list' && (
            <PieceList
              content={content}
              system={system}
              selectedIds={selection}
              onSelect={(pieceId) => {
                setSelectedIds([pieceId]);
                setTab('piece');
              }}
            />
          )}
        </div>
      </div>

      <Dialog
        open={confirmRelease}
        title="Anlage freigeben?"
        onClose={() => setConfirmRelease(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmRelease(false)}>
              Abbrechen
            </Button>
            <Button
              variant="primary"
              icon="check"
              onClick={() => {
                setConfirmRelease(false);
                void editor.release();
              }}
            >
              Freigeben
            </Button>
          </>
        }
      >
        <p>
          Die Prüfung findet keine Fehler. Nach der Freigabe kann die Anlage für Aufstellung und
          Aufträge verwendet werden. Jede spätere Änderung am Gleisplan setzt sie wieder auf Entwurf
          zurück.
        </p>
        {editor.validation.issues.length > 0 && (
          <p className="small">
            Offene Hinweise: {editor.validation.issues.map((entry) => entry.message).join(' · ')}
          </p>
        )}
      </Dialog>

      <Dialog
        open={editor.pendingChange !== null}
        title="Freigabe zurücksetzen?"
        onClose={editor.discardPendingChange}
        footer={
          <>
            <Button variant="ghost" onClick={editor.discardPendingChange}>
              Abbrechen
            </Button>
            <Button variant="primary" onClick={editor.confirmPendingChange}>
              Ändern und auf Entwurf setzen
            </Button>
          </>
        }
      >
        <p>
          Die Anlage ist freigegeben. Diese Änderung setzt sie auf Entwurf zurück; danach muss sie
          erneut geprüft und freigegeben werden.
        </p>
      </Dialog>
    </div>
  );
}

function zoom(box: ViewBox, factor: number): ViewBox {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const width = Math.min(12000, Math.max(150, box.width * factor));
  const height = (box.height * width) / box.width;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}
