import { useState } from 'react';
import { navigate } from '../../app/navigation';
import { hrefFor } from '../../app/router';
import { notify, notifyError } from '../../app/toasts';
import { emptyContent, type Layout } from '../../domain/track/layout';
import { validateLayout } from '../../domain/track/validation';
import { exampleLayouts, type ExampleLayout } from '../../library/exampleLayouts';
import { findTrackSystem, trackSystems } from '../../library/trackSystems';
import { repository, useLiveQuery } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, Dialog, EmptyState, Field } from '../../ui/components';
import { TrackThumbnail } from '../editor/TrackCanvas';

const maxBoardMm = 20000;

export function LayoutsPage() {
  const layouts = useLiveQuery(() => repository.listLayouts(), 'layouts');
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<Layout | null>(null);
  const [deleting, setDeleting] = useState<Layout | null>(null);

  const copyExample = async (example: ExampleLayout) => {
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
    }
  };

  return (
    <>
      <PageHeader
        kicker="Anlagenverwaltung"
        title="Anlagen"
        description="Mitgelieferte Beispielanlagen sind schreibgeschützt. Kopieren, bearbeiten und als eigene Anlage speichern."
        actions={
          <Button variant="primary" icon="edit" onClick={() => setCreating(true)}>
            Neue Anlage
          </Button>
        }
      />

      <h2 className="section-title">Eigene Anlagen</h2>
      {layouts.status === 'loading' && <p className="muted">Lädt …</p>}
      {layouts.status === 'error' && (
        <p role="alert">Die Anlagen konnten nicht geladen werden: {String(layouts.error)}</p>
      )}
      {layouts.status === 'ready' &&
        (layouts.value.length === 0 ? (
          <EmptyState title="Noch keine eigene Anlage">
            Lege eine neue Anlage an oder kopiere eine Beispielanlage.
          </EmptyState>
        ) : (
          <div className="layout-grid">
            {layouts.value.map((layout) => (
              <OwnLayoutCard
                key={layout.id}
                layout={layout}
                onRename={() => setRenaming(layout)}
                onDelete={() => setDeleting(layout)}
              />
            ))}
          </div>
        ))}

      <h2 className="section-title">Beispielanlagen</h2>
      <div className="layout-grid">
        {exampleLayouts().map((example) => {
          const system = findTrackSystem(example.trackSystemId);
          return (
            <article key={example.id} className="layout-card">
              <a
                className="layout-card__preview"
                href={hrefFor({ name: 'example', exampleId: example.id })}
                aria-label={`${example.content.name} ansehen`}
              >
                {system && <TrackThumbnail content={example.content} system={system} />}
              </a>
              <div className="layout-card__body">
                <h3>{example.content.name}</h3>
                <p className="small">{example.description}</p>
                <p className="layout-card__badges">
                  <Badge kind="neutral">Schreibgeschützt</Badge>
                  {example.report.hypothesisPieceIds.length > 0 && (
                    <Badge kind="negative" icon="negative">
                      Geometrie ungeklärt ({example.report.hypothesisPieceIds.join(', ')})
                    </Badge>
                  )}
                </p>
                <div className="button-row">
                  <Button onClick={() => navigate({ name: 'example', exampleId: example.id })}>
                    Ansehen
                  </Button>
                  <Button variant="primary" icon="edit" onClick={() => void copyExample(example)}>
                    Kopieren
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <NewLayoutDialog open={creating} onClose={() => setCreating(false)} />
      <RenameDialog layout={renaming} onClose={() => setRenaming(null)} />
      <Dialog
        open={deleting !== null}
        title="Anlage löschen?"
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const target = deleting;
                setDeleting(null);
                if (target)
                  repository
                    .deleteLayout(target.id)
                    .then(() => notify(`„${target.name}“ gelöscht.`))
                    .catch(notifyError);
              }}
            >
              Löschen
            </Button>
          </>
        }
      >
        <p>
          „{deleting?.name}“ wird von diesem Gerät entfernt. Das lässt sich nicht rückgängig machen.
        </p>
      </Dialog>
    </>
  );
}

function OwnLayoutCard({
  layout,
  onRename,
  onDelete,
}: {
  layout: Layout;
  onRename: () => void;
  onDelete: () => void;
}) {
  const system = findTrackSystem(layout.trackSystemId);
  const errors = system
    ? validateLayout(layout, system).issues.filter((issue) => issue.severity === 'error').length
    : 0;
  return (
    <article className="layout-card">
      <a
        className="layout-card__preview"
        href={hrefFor({ name: 'editor', layoutId: layout.id })}
        aria-label={`${layout.name} bearbeiten`}
      >
        {system && <TrackThumbnail content={layout} system={system} />}
      </a>
      <div className="layout-card__body">
        <h3>{layout.name}</h3>
        <p className="small muted">
          {layout.pieces.length} Gleise · {layout.locations.length} Standorte ·{' '}
          {layout.boardMm.width} × {layout.boardMm.height} mm
        </p>
        <p className="layout-card__badges">
          {layout.status === 'released' ? (
            <Badge kind="positive" icon="check">
              Freigegeben
            </Badge>
          ) : (
            <Badge kind="neutral">Entwurf</Badge>
          )}
          {errors > 0 && <Badge kind="negative">{errors} Fehler</Badge>}
        </p>
        <div className="button-row">
          <Button
            variant="primary"
            icon="edit"
            onClick={() => navigate({ name: 'editor', layoutId: layout.id })}
          >
            Bearbeiten
          </Button>
          <Button onClick={onRename}>Umbenennen</Button>
          <Button variant="danger" onClick={onDelete}>
            Löschen
          </Button>
        </div>
      </div>
    </article>
  );
}

function NewLayoutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [width, setWidth] = useState('1940');
  const [height, setHeight] = useState('600');
  const [systemId, setSystemId] = useState(trackSystems[0]?.id ?? '');
  const w = Number(width);
  const h = Number(height);
  const sizeValid =
    Number.isInteger(w) &&
    Number.isInteger(h) &&
    w >= 200 &&
    h >= 200 &&
    w <= maxBoardMm &&
    h <= maxBoardMm;
  const valid = name.trim().length > 0 && sizeValid && systemId !== '';

  const create = async () => {
    try {
      const layout = await repository.createLayout(
        emptyContent(name.trim(), { width: w, height: h }),
        systemId,
        { kind: 'new' },
      );
      onClose();
      setName('');
      navigate({ name: 'editor', layoutId: layout.id });
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <Dialog
      open={open}
      title="Neue Anlage"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={!valid} onClick={() => void create()}>
            Anlegen
          </Button>
        </>
      }
    >
      <Field label="Name">
        {(id) => (
          <input
            id={id}
            className="input"
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <Field label="Gleissystem">
        {(id) => (
          <select
            id={id}
            className="input"
            value={systemId}
            onChange={(event) => setSystemId(event.target.value)}
          >
            {trackSystems.map((system) => (
              <option key={system.id} value={system.id}>
                {system.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="form-row">
        <Field label="Breite (mm)">
          {(id) => (
            <input
              id={id}
              type="number"
              className="input"
              min={200}
              max={maxBoardMm}
              value={width}
              onChange={(event) => setWidth(event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Tiefe (mm)"
          hint={sizeValid ? undefined : 'Ganze Millimeter zwischen 200 und 20 000.'}
        >
          {(id) => (
            <input
              id={id}
              type="number"
              className="input"
              min={200}
              max={maxBoardMm}
              value={height}
              onChange={(event) => setHeight(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}

function RenameDialog({ layout, onClose }: { layout: Layout | null; onClose: () => void }) {
  const [name, setName] = useState('');
  const [forId, setForId] = useState<string | null>(null);
  if (layout && forId !== layout.id) {
    setForId(layout.id);
    setName(layout.name);
  }
  const save = async () => {
    if (!layout) return;
    try {
      await repository.renameLayout(layout.id, name.trim(), layout.revision);
      onClose();
    } catch (error) {
      notifyError(error);
    }
  };
  return (
    <Dialog
      open={layout !== null}
      title="Anlage umbenennen"
      onClose={() => {
        setForId(null);
        onClose();
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={name.trim().length === 0} onClick={() => void save()}>
            Speichern
          </Button>
        </>
      }
    >
      <Field label="Name">
        {(id) => (
          <input
            id={id}
            className="input"
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
    </Dialog>
  );
}
