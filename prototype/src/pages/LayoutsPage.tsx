import { useMemo, useState } from 'react';
import { useDemo } from '../app/DemoContext';
import { navigate } from '../app/navigation';
import { PageHeader } from '../components/AppShell';
import { Badge, Button, DemoTag, Panel } from '../components/ui';
import {
  billOfMaterials,
  demoLayout,
  timesaverLayout,
  trackCatalog,
  trackIconUrl,
} from '../data/repository';
import { buildTrackPlanPreview } from '../trackplan/geometry';
import { TrackPlanThumbnail } from '../trackplan/TrackPlanCanvas';

interface LayoutCopy {
  id: string;
  name: string;
}

export function LayoutsPage() {
  const { notify } = useDemo();
  const [copies, setCopies] = useState<LayoutCopy[]>([]);
  const bom = useMemo(() => billOfMaterials(timesaverLayout), []);
  const preview = useMemo(() => buildTrackPlanPreview(timesaverLayout, trackCatalog.items), []);
  const { summary } = preview;
  const catalogStats = useMemo(() => {
    const enabled = trackCatalog.items.filter((i) => i.solverEnabled).length;
    return {
      total: trackCatalog.items.length,
      enabled,
      locked: trackCatalog.items.length - enabled,
    };
  }, []);

  const copyLayout = () => {
    const number = copies.length + 1;
    setCopies([...copies, { id: `copy-${Date.now()}`, name: `Timesaver – meine Kopie ${number}` }]);
    notify('Kopie angelegt (Demo, nicht gespeichert). Das Original bleibt unverändert.');
  };

  return (
    <>
      <PageHeader
        kicker="Anlagenverwaltung"
        title="Anlagen"
        description="Mitgelieferte Beispielanlagen sind schreibgeschützt. Kopieren, bearbeiten und als eigene Anlage speichern."
        actions={
          <Button
            variant="primary"
            icon="edit"
            onClick={() => notify('Neue Anlage anlegen folgt in Phase 1.')}
          >
            Neue Anlage
          </Button>
        }
      />

      <div className="layout-grid">
        <article className="layout-card">
          <div className="layout-card__preview layout-card__preview--plan" aria-hidden="true">
            <TrackPlanThumbnail preview={preview} board={timesaverLayout.boardMm} />
            <span>
              {timesaverLayout.boardMm.width} × {timesaverLayout.boardMm.height} mm
            </span>
          </div>
          <div className="layout-card__body">
            <h2>{timesaverLayout.name}</h2>
            <p className="small muted">
              Beispielanlage · Märklin C-Gleis · {timesaverLayout.pieces.length} Gleiselemente · aus
              GLP-Projekt importiert
            </p>
            <div className="badge-row">
              <Badge kind="neutral" icon="position">
                Schreibgeschützt
              </Badge>
              <Badge kind="order" icon="help">
                Import-Entwurf
              </Badge>
              <Badge kind="negative" icon="negative">
                Solver gesperrt
              </Badge>
            </div>
            <p className="small">
              {summary.matchingConnections} von {summary.connectionCount} Anschlüssen geometrisch
              stimmig · {summary.openEndCount} Prellböcke · Standorte noch nicht festgelegt
            </p>
            <div className="button-row">
              <Button variant="primary" icon="edit" onClick={() => navigate('editor')}>
                Im Editor öffnen
              </Button>
              <Button icon="export" onClick={copyLayout}>
                Als eigene Anlage kopieren
              </Button>
            </div>
          </div>
        </article>

        <article className="layout-card">
          <div className="layout-card__preview layout-card__preview--locations" aria-hidden="true">
            <span>{demoLayout.locations.length} Standorte</span>
          </div>
          <div className="layout-card__body">
            <h2>{demoLayout.name}</h2>
            <p className="small muted">
              Spielbeispiel für den Dummy · Standorte mit Kapazitätsrichtwerten · keine Topologie
            </p>
            <div className="badge-row">
              <Badge kind="neutral" icon="position">
                Schreibgeschützt
              </Badge>
              <Badge kind="negative" icon="negative">
                Topologie nicht konfiguriert
              </Badge>
              <DemoTag>fiktiv</DemoTag>
            </div>
            <div className="button-row">
              <Button icon="location" onClick={() => navigate('locations')}>
                Standorte ansehen
              </Button>
            </div>
          </div>
        </article>

        {copies.map((copy) => (
          <article key={copy.id} className="layout-card layout-card--own">
            <div className="layout-card__body">
              <h2>{copy.name}</h2>
              <p className="small muted">Eigene Anlage · Entwurf · Kopie des Timesaver</p>
              <div className="badge-row">
                <Badge kind="order" icon="edit">
                  Entwurf
                </Badge>
                <DemoTag>nicht gespeichert</DemoTag>
              </div>
              <div className="button-row">
                <Button icon="edit" onClick={() => navigate('editor')}>
                  Bearbeiten
                </Button>
                <Button
                  variant="ghost"
                  icon="close"
                  onClick={() => setCopies(copies.filter((c) => c.id !== copy.id))}
                >
                  Löschen
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="two-col">
        <Panel title="Stückliste Timesaver">
          <table className="bom">
            <thead>
              <tr>
                <th scope="col">Artikel</th>
                <th scope="col">Bezeichnung</th>
                <th scope="col" className="num">
                  Anzahl
                </th>
              </tr>
            </thead>
            <tbody>
              {bom.map((row) => {
                const item = trackCatalog.items.find((i) => i.articleNumber === row.articleNumber);
                const icon = item ? trackIconUrl(item) : undefined;
                return (
                  <tr key={row.articleNumber}>
                    <td>
                      <span className="bom__article">
                        {icon && <img src={icon} alt="" />}
                        {row.articleNumber}
                      </span>
                    </td>
                    <td>
                      {item?.name ?? 'Unbekannt'}
                      {item && !item.solverEnabled && (
                        <span className="text-negative small"> · in Prüfung</span>
                      )}
                    </td>
                    <td className="num">{row.count}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Summe</td>
                <td className="num">{timesaverLayout.pieces.length}</td>
              </tr>
            </tfoot>
          </table>
        </Panel>
        <Panel title="Gleisbibliotheken">
          <div className="library-card">
            <strong>
              {trackCatalog.manufacturer} {trackCatalog.trackSystem}-Gleis · Spur H0 (
              {trackCatalog.gaugeMm} mm)
            </strong>
            <p className="small">
              {catalogStats.total} Artikel · {catalogStats.enabled} vorläufig geometrisch
              freigegeben · {catalogStats.locked} in Prüfung (Kreuzungen, DKW, Bogenweichen,
              Drehscheibe …)
            </p>
            <Button size="small" onClick={() => navigate('editor')}>
              In der Editor-Bibliothek ansehen
            </Button>
          </div>
          <p className="small muted">
            Weitere Gleissysteme werden später als eigene Bibliothek ergänzt.
          </p>
        </Panel>
      </div>
    </>
  );
}
