// Zustand des Gleisplaneditors: Inhalt mit Rückgängig/Wiederholen, Auswahl, Ansatzpunkt,
// Zieh-Vorschau mit Einrasten und automatisches Speichern als Entwurf.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { notify, notifyError } from '../../app/toasts';
import type { TrackSystem } from '../../domain/track/catalog';
import type { Layout, LayoutContent, PortRef } from '../../domain/track/layout';
import {
  applySnap,
  connectedGroup,
  findSnap,
  movePieces,
  type SnapCandidate,
} from '../../domain/track/placement';
import { validateLayout } from '../../domain/track/validation';
import { repository } from '../../storage/instance';
import { ConcurrentEditError } from '../../storage/repository';

const historyLimit = 100;
const saveDelayMs = 400;

export type SaveState = 'saved' | 'pending' | 'saving' | 'error' | 'conflict';

interface History {
  past: LayoutContent[];
  present: LayoutContent;
  future: LayoutContent[];
}

export interface DragState {
  groupIds: string[];
  dx: number;
  dy: number;
  snap: SnapCandidate | null;
}

/** Alle Stücke, die mit den gewählten verbunden sind (bewegen sich gemeinsam). */
export function groupOf(content: LayoutContent, pieceIds: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const id of pieceIds) for (const member of connectedGroup(content, id)) ids.add(member);
  return [...ids];
}

export function useEditor(
  layout: Layout | null,
  initial: LayoutContent,
  system: TrackSystem,
  readOnly: boolean,
) {
  const [history, setHistory] = useState<History>({ past: [], present: initial, future: [] });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [attachPort, setAttachPort] = useState<PortRef | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [status, setStatus] = useState(layout?.status ?? 'draft');
  /** Änderung, die auf Bestätigung wartet, weil sie die Freigabe zurücksetzt. */
  const [pendingChange, setPendingChange] = useState<LayoutContent | null>(null);
  const revision = useRef(layout?.revision ?? 0);
  const dirty = useRef(false);

  const content = history.present;

  const commit = useCallback(
    (next: LayoutContent) => {
      if (readOnly || next === history.present) return;
      if (status === 'released' && !pendingChange) {
        setPendingChange(next);
        return;
      }
      dirty.current = true;
      setHistory((current) => ({
        past: [...current.past, current.present].slice(-historyLimit),
        present: next,
        future: [],
      }));
      setSaveState('pending');
    },
    [history.present, pendingChange, readOnly, status],
  );

  const confirmPendingChange = useCallback(() => {
    if (!pendingChange) return;
    const next = pendingChange;
    setStatus('draft');
    setPendingChange(null);
    dirty.current = true;
    setHistory((current) => ({
      past: [...current.past, current.present].slice(-historyLimit),
      present: next,
      future: [],
    }));
    setSaveState('pending');
  }, [pendingChange]);

  const undo = useCallback(() => {
    if (readOnly) return;
    setHistory((current) => {
      const previous = current.past.at(-1);
      if (!previous) return current;
      dirty.current = true;
      setSaveState('pending');
      return {
        past: current.past.slice(0, -1),
        present: previous,
        future: [current.present, ...current.future],
      };
    });
  }, [readOnly]);

  const redo = useCallback(() => {
    if (readOnly) return;
    setHistory((current) => {
      const [next, ...rest] = current.future;
      if (!next) return current;
      dirty.current = true;
      setSaveState('pending');
      return { past: [...current.past, current.present], present: next, future: rest };
    });
  }, [readOnly]);

  // Automatisch speichern: kurz nach der letzten Änderung, sofort beim Verlassen der Seite,
  // beim Wechsel in einen anderen Tab und beim Schließen des Editors.
  const latest = useRef(content);
  const saving = useRef(false);
  useEffect(() => {
    latest.current = content;
  }, [content]);

  const saveNow = useCallback(() => {
    if (!layout || readOnly || !dirty.current || saving.current) return;
    saving.current = true;
    dirty.current = false;
    setSaveState('saving');
    repository
      .saveLayoutContent(layout.id, latest.current, revision.current)
      .then((saved) => {
        revision.current = saved.revision;
        setStatus(saved.status);
        setSaveState(dirty.current ? 'pending' : 'saved');
      })
      .catch((error: unknown) => {
        setSaveState(error instanceof ConcurrentEditError ? 'conflict' : 'error');
        notifyError(error);
      })
      .finally(() => {
        saving.current = false;
      });
  }, [layout, readOnly]);

  useEffect(() => {
    if (saveState !== 'pending') return;
    const timer = window.setTimeout(saveNow, saveDelayMs);
    return () => window.clearTimeout(timer);
  }, [content, saveNow, saveState]);

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') saveNow();
    };
    // Noch nicht gespeicherte Änderungen: Browser fragt vor dem Schließen nach.
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty.current && !saving.current) return;
      saveNow();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', saveNow);
      document.removeEventListener('visibilitychange', onHidden);
      saveNow();
    };
  }, [saveNow]);

  const release = useCallback(async () => {
    if (!layout) return;
    try {
      const released = await repository.releaseLayout(layout.id, revision.current, system);
      revision.current = released.revision;
      setStatus('released');
      // Nach der Freigabe kein stilles Rückgängig in die freigegebene Fassung.
      setHistory((current) => ({ past: [], present: current.present, future: [] }));
      notify('Anlage freigegeben. Weitere Änderungen setzen die Freigabe zurück.');
    } catch (error) {
      notifyError(error);
    }
  }, [layout, system]);

  // Ziehen: Vorschau mit Einrastziel, beim Loslassen übernehmen.
  const dragPiece = useCallback(
    (pieceId: string, dx: number, dy: number, phase: 'start' | 'move' | 'end') => {
      if (readOnly) return;
      const base = history.present;
      const seeds = selectedIds.includes(pieceId) ? selectedIds : [pieceId];
      const groupIds = drag?.groupIds ?? groupOf(base, seeds);
      if (phase === 'start') {
        if (!selectedIds.includes(pieceId)) setSelectedIds([pieceId]);
        setDrag({ groupIds, dx: 0, dy: 0, snap: null });
        return;
      }
      const moved = movePieces(base, groupIds, dx, dy);
      const snap = findSnap(moved, system, groupIds);
      if (phase === 'move') {
        setDrag({ groupIds, dx, dy, snap });
        return;
      }
      setDrag(null);
      commit(snap ? applySnap(moved, system, groupIds, snap) : moved);
      if (snap) notify(`Eingerastet an ${snap.target.ref.pieceId}/${snap.target.ref.portId}.`);
    },
    [commit, drag?.groupIds, history.present, readOnly, selectedIds, system],
  );

  const displayed = useMemo(
    () => (drag ? movePieces(content, drag.groupIds, drag.dx, drag.dy) : content),
    [content, drag],
  );

  const validation = useMemo(() => validateLayout(content, system), [content, system]);

  return {
    content,
    displayed,
    commit,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    selectedIds,
    setSelectedIds,
    attachPort,
    setAttachPort,
    drag,
    dragPiece,
    saveState,
    status,
    release,
    validation,
    pendingChange,
    confirmPendingChange,
    discardPendingChange: () => setPendingChange(null),
  };
}

export type EditorState = ReturnType<typeof useEditor>;
