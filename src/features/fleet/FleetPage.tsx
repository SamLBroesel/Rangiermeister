import { useMemo, useState } from 'react';
import { navigate } from '../../app/navigation';
import { notify, notifyError } from '../../app/toasts';
import {
  displayName,
  emptyVehicle,
  sortVehicles,
  vehicleDataOf,
  vehicleFromTemplate,
  type TemplateView,
  type Vehicle,
  type VehicleData,
  type VehicleKind,
  type VehicleSort,
} from '../../domain/fleet/vehicle';
import { libraryTemplates } from '../../library/vehicleLibrary';
import { repository, useLiveQuery } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Badge, Button, Dialog, EmptyState, Icon, Segmented, Toggle } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';
import { VehicleDialog } from './VehicleDialog';

type Availability = 'all' | 'available' | 'off';

const texts: Record<VehicleKind, { title: string; one: string; own: string; description: string }> =
  {
    locomotive: {
      title: 'Lokomotiven',
      one: 'Lok',
      own: 'Eigene Lok',
      description:
        'Deine Rangierloks. Längen bitte selbst über Puffer messen; Bibliothekswerte sind nicht vermessen.',
    },
    wagon: {
      title: 'Güterwagen',
      one: 'Wagen',
      own: 'Eigener Wagen',
      description: 'Deine Güterwagen mit Bauart und Ladung. Länge über Puffer bitte selbst messen.',
    },
  };

type Editing =
  | { mode: 'new'; data: VehicleData; templateId: string | null }
  | { mode: 'edit'; vehicle: Vehicle };

export function FleetPage({ kind }: { kind: VehicleKind }) {
  const vehicles = useLiveQuery(() => repository.listVehicles(kind), `vehicles-${kind}`);
  const [axles, setAxles] = useState('all');
  const [type, setType] = useState('all');
  const [availability, setAvailability] = useState<Availability>('all');
  const [sort, setSort] = useState<VehicleSort>('default');
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Vehicle | null>(null);
  const text = texts[kind];

  const list = useMemo(() => (vehicles.status === 'ready' ? vehicles.value : []), [vehicles]);
  const types = useMemo(
    () =>
      [...new Set(list.map((vehicle) => vehicle.vehicleType).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'de'),
      ),
    [list],
  );
  const filtered = sortVehicles(
    list.filter(
      (vehicle) =>
        (axles === 'all' || String(vehicle.axles) === axles) &&
        (type === 'all' || vehicle.vehicleType === type) &&
        (availability === 'all' || (availability === 'available') === vehicle.available),
    ),
    sort,
  );

  const toggleAvailable = (vehicle: Vehicle, available: boolean) => {
    repository
      .updateVehicle(vehicle.id, { ...vehicleDataOf(vehicle), available }, vehicle.revision)
      .catch(notifyError);
  };

  return (
    <>
      <PageHeader
        kicker="Fuhrpark"
        title={text.title}
        description={text.description}
        actions={
          <>
            <Button
              icon="edit"
              onClick={() =>
                setEditing({ mode: 'new', data: emptyVehicle(kind), templateId: null })
              }
            >
              {text.own}
            </Button>
            <Button
              variant="primary"
              icon={kind === 'locomotive' ? 'train' : 'wagon'}
              onClick={() => setPicking(true)}
            >
              Aus Bibliothek
            </Button>
          </>
        }
      />

      <Segmented<VehicleKind>
        label="Fahrzeugart"
        value={kind}
        onChange={(next) => navigate({ name: 'fleet', kind: next })}
        options={[
          { value: 'locomotive', label: 'Lokomotiven' },
          { value: 'wagon', label: 'Güterwagen' },
        ]}
      />

      {list.length > 0 && (
        <div className="filter-bar">
          <label className="select-inline">
            <span>Achsen</span>
            <select
              className="input"
              value={axles}
              onChange={(event) => setAxles(event.target.value)}
            >
              <option value="all">alle</option>
              {[...new Set(list.map((vehicle) => vehicle.axles).filter((value) => value !== null))]
                .sort((a, b) => (a ?? 0) - (b ?? 0))
                .map((value) => (
                  <option key={value} value={String(value)}>
                    {value}
                  </option>
                ))}
            </select>
          </label>
          <label className="select-inline">
            <span>Bauart</span>
            <select
              className="input"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="all">alle</option>
              {types.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </label>
          <label className="select-inline">
            <span>Sortierung</span>
            <select
              className="input"
              value={sort}
              onChange={(event) => setSort(event.target.value as VehicleSort)}
            >
              <option value="default">Standard</option>
              <option value="length-asc">Länge aufsteigend</option>
              <option value="length-desc">Länge absteigend</option>
              <option value="axles-asc">Achsen aufsteigend</option>
              <option value="axles-desc">Achsen absteigend</option>
            </select>
          </label>
          <Segmented<Availability>
            label="Einsatzbereitschaft"
            value={availability}
            onChange={setAvailability}
            options={[
              { value: 'all', label: 'Alle' },
              { value: 'available', label: 'Einsatzbereit' },
              { value: 'off', label: 'Abgestellt' },
            ]}
          />
        </div>
      )}

      {vehicles.status === 'loading' && <p className="muted">Lädt …</p>}
      {vehicles.status === 'error' && <p role="alert">Der Fuhrpark konnte nicht geladen werden.</p>}
      {vehicles.status === 'ready' && list.length === 0 && (
        <EmptyState
          title={`Noch keine ${text.title}`}
          action={
            <Button variant="primary" onClick={() => setPicking(true)}>
              Aus Bibliothek hinzufügen
            </Button>
          }
        >
          Übernimm Fahrzeuge aus der mitgelieferten Bibliothek oder lege eigene mit Foto an.
        </EmptyState>
      )}
      {list.length > 0 && filtered.length === 0 && (
        <p className="muted">Kein Fahrzeug entspricht den Filtern.</p>
      )}

      <div className={`vehicle-grid${kind === 'locomotive' ? ' vehicle-grid--locos' : ''}`}>
        {filtered.map((vehicle) => (
          <article
            key={vehicle.id}
            className={`vehicle-card${kind === 'wagon' ? ' vehicle-card--wagon' : ''}${vehicle.available ? '' : ' is-off'}`}
          >
            <VehicleImage
              image={vehicle.image}
              alt={vehicle.name}
              className="vehicle-card__image"
            />
            <div className="vehicle-card__body">
              <h2 className="vehicle-card__title">{vehicle.name}</h2>
              <p className="small muted">
                {[
                  vehicle.vehicleType,
                  vehicle.operator,
                  [vehicle.manufacturer, vehicle.articleNumber].filter(Boolean).join(' '),
                  vehicle.axles ? `${vehicle.axles} Achsen` : null,
                  kind === 'wagon' ? vehicle.cargo : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {kind === 'locomotive' && (
                <div className="feature-row" aria-label="Ausstattung">
                  <span className={`feature${vehicle.sound ? ' is-on' : ''}`}>
                    <Icon name="sound" size={14} /> Sound
                  </span>
                  <span className={`feature${vehicle.smoke ? ' is-on' : ''}`}>
                    <Icon name="smoke" size={14} /> Rauch
                  </span>
                  <span className={`feature${vehicle.light ? ' is-on' : ''}`}>
                    <Icon name="light" size={14} /> Licht
                  </span>
                </div>
              )}
              <p className="small">
                {vehicle.measuredLengthMm === null ? (
                  <Badge kind="order">Länge nicht vermessen</Badge>
                ) : (
                  <>Länge über Puffer: {vehicle.measuredLengthMm} mm</>
                )}
              </p>
              <div className="vehicle-card__footer">
                <Toggle
                  label="Einsatzbereit"
                  checked={vehicle.available}
                  onChange={(value) => toggleAvailable(vehicle, value)}
                />
                <Button
                  size="small"
                  icon="edit"
                  ariaLabel={`${displayName(vehicle)} bearbeiten`}
                  onClick={() => setEditing({ mode: 'edit', vehicle })}
                />
                <Button
                  size="small"
                  variant="ghost"
                  icon="close"
                  ariaLabel={`${displayName(vehicle)} löschen`}
                  onClick={() => setDeleting(vehicle)}
                />
              </div>
            </div>
          </article>
        ))}
      </div>

      {picking && (
        <LibraryPicker
          kind={kind}
          onClose={() => setPicking(false)}
          onPick={(template) => {
            setPicking(false);
            setEditing({
              mode: 'new',
              data: vehicleFromTemplate(template),
              templateId: template.id,
            });
          }}
        />
      )}
      {editing && (
        <VehicleDialog
          title={
            editing.mode === 'new'
              ? `${text.one} hinzufügen`
              : `${displayName(editing.vehicle)} bearbeiten`
          }
          initial={editing.mode === 'new' ? editing.data : vehicleDataOf(editing.vehicle)}
          onClose={() => setEditing(null)}
          onSave={async (data) => {
            if (editing.mode === 'new') {
              await repository.createVehicle(data, editing.templateId);
              notify(`${data.name} hinzugefügt.`);
            } else {
              await repository.updateVehicle(editing.vehicle.id, data, editing.vehicle.revision);
              notify('Gespeichert.');
            }
          }}
        />
      )}
      <Dialog
        open={deleting !== null}
        title="Fahrzeug löschen?"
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
                    .deleteVehicle(target.id)
                    .then(() => notify(`${displayName(target)} gelöscht.`))
                    .catch(notifyError);
              }}
            >
              Löschen
            </Button>
          </>
        }
      >
        <p>
          „{deleting ? displayName(deleting) : ''}“ wird aus dem Fuhrpark entfernt. Zum
          vorübergehenden Abstellen besser „Einsatzbereit“ ausschalten.
        </p>
      </Dialog>
    </>
  );
}

function LibraryPicker({
  kind,
  onClose,
  onPick,
}: {
  kind: VehicleKind;
  onClose: () => void;
  onPick: (template: TemplateView) => void;
}) {
  const templates = libraryTemplates.filter((template) => template.kind === kind);
  return (
    <Dialog open title="Aus der Bibliothek wählen" onClose={onClose}>
      <p className="small muted">
        Fahrzeuge aus der eigenen Fahrzeugdatenbank mit allen Daten (Länge, Kupplung, Ausstattung);
        beim Übernehmen noch änderbar.
      </p>
      <ul className="library-picker">
        {templates.map((template) => (
          <li key={template.id}>
            <button type="button" className="library-picker__item" onClick={() => onPick(template)}>
              <VehicleImage
                image={template.image}
                alt={template.name}
                className="library-picker__image"
              />
              <span>
                <strong>{template.name}</strong>
                <span className="small muted">
                  {' '}
                  {[
                    template.vehicle?.manufacturer,
                    template.vehicle?.articleNumber,
                    template.vehicleType,
                    template.axles ? `${template.axles} Achsen` : null,
                    template.nominalLengthMm ? `${template.nominalLengthMm} mm` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
