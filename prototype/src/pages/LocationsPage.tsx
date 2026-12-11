import { useState } from 'react';
import { useDemo } from '../app/DemoContext';
import { PageHeader } from '../components/AppShell';
import {
  AssetImage,
  Badge,
  Button,
  DemoTag,
  Dialog,
  Field,
  Notice,
  Segmented,
} from '../components/ui';
import { demoLayout } from '../data/repository';
import type { Location } from '../model/types';

const roleLabels: Record<Location['role'], string> = {
  siding: 'Anschlussgleis',
  interchange: 'Übergabegleis',
  locomotive: 'Lokstellplatz',
};

export function LocationsPage() {
  const { session, notify } = useDemo();
  const [editing, setEditing] = useState<Location | null>(null);
  const [referenceEnd, setReferenceEnd] = useState<'left' | 'right'>('left');
  return (
    <>
      <PageHeader
        kicker="Anlage"
        title="Standorte"
        description={`${demoLayout.name}: Standorte fassen Gleisabschnitte zusammen, nummerieren Stellplätze und legen die Bezugsseite für „vorderster“ fest.`}
        actions={
          <Button
            variant="primary"
            icon="location"
            onClick={() => notify('Standort anlegen erfolgt in Phase 1 im Gleisplaneditor.')}
          >
            Standort hinzufügen
          </Button>
        }
      />
      <Notice tone="warning">
        Längen und Kapazitäten sind Richtwerte der fiktiven Beispielanlage, keine Messwerte. Eine
        Zuordnung zu Gleisen fehlt noch.
      </Notice>
      <div className="location-grid">
        {demoLayout.locations.map((location) => {
          const occupied = session?.occupancy[location.id]?.length ?? 0;
          return (
            <article key={location.id} className="location-card">
              <AssetImage path={location.image} alt="" className="location-card__image" />
              <div className="location-card__body">
                <h2>{location.name}</h2>
                <div className="badge-row">
                  <Badge kind="location" icon="location">
                    {roleLabels[location.role]}
                  </Badge>
                  <Badge kind="position" icon="position">
                    {location.capacityHint} Stellplätze
                  </Badge>
                </div>
                <dl className="props props--inline">
                  <dt>Nutzlänge</dt>
                  <dd>
                    {location.lengthMm} mm <DemoTag>Richtwert</DemoTag>
                  </dd>
                  <dt>Belegung</dt>
                  <dd>{session ? `${occupied} von ${location.capacityHint}` : '–'}</dd>
                  <dt>Gleiszuordnung</dt>
                  <dd className="text-warn">nicht zugeordnet</dd>
                </dl>
                <Button size="small" icon="edit" onClick={() => setEditing(location)}>
                  Bearbeiten
                </Button>
              </div>
            </article>
          );
        })}
        <article className="location-card location-card--hint">
          <AssetImage path="locations/lokschuppen.webp" alt="" className="location-card__image" />
          <div className="location-card__body">
            <h2>Lokschuppen</h2>
            <div className="badge-row">
              <Badge kind="locomotive" icon="train">
                {roleLabels.locomotive}
              </Badge>
              <DemoTag>Grafik vorhanden, nicht in Beispieldaten</DemoTag>
            </div>
            <p className="small muted">
              Lokpositionen werden getrennt von Wagenstellplätzen geführt (z. B. für „Ölverlust“).
            </p>
          </div>
        </article>
      </div>

      {editing && (
        <Dialog
          open
          title={editing.name}
          onClose={() => setEditing(null)}
          footer={
            <Button
              variant="primary"
              onClick={() => {
                setEditing(null);
                notify('Nur Darstellung – nicht gespeichert.');
              }}
            >
              Schließen
            </Button>
          }
        >
          <AssetImage path={editing.image} alt="" className="dialog__image" />
          <Field label="Name">
            {(id) => <input id={id} className="input" defaultValue={editing.name} />}
          </Field>
          <Field
            label="Nutzlänge (mm)"
            hint="Grenzzeichen und Sicherheitsabstand mindern die nutzbare Länge."
          >
            {(id) => (
              <input id={id} className="input" type="number" defaultValue={editing.lengthMm} />
            )}
          </Field>
          <Field label="Kapazitätsrichtwert (Wagen)">
            {(id) => (
              <input id={id} className="input" type="number" defaultValue={editing.capacityHint} />
            )}
          </Field>
          <div className="field">
            <span className="field__label">Bezugsseite („vorderster Wagen“)</span>
            <Segmented<'left' | 'right'>
              label="Bezugsseite"
              value={referenceEnd}
              onChange={setReferenceEnd}
              options={[
                { value: 'left', label: 'Zufahrt links' },
                { value: 'right', label: 'Zufahrt rechts' },
              ]}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
