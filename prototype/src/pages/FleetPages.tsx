import { useMemo, useState } from 'react';
import { useDemo } from '../app/DemoContext';
import { PageHeader } from '../components/AppShell';
import {
  AssetImage,
  Badge,
  Button,
  DemoTag,
  Dialog,
  Field,
  Icon,
  Segmented,
  Toggle,
} from '../components/ui';
import { exampleLengthIds } from '../mocks/fleet';
import type { Locomotive, Wagon } from '../model/types';

function LengthLabel({ id, value }: { id: string; value: number | null }) {
  if (value === null) return <span className="text-warn">Länge nicht vermessen</span>;
  return (
    <span>
      {value} mm {exampleLengthIds.has(id) && <DemoTag>Beispielwert</DemoTag>}
    </span>
  );
}

function AvailabilityBadge({ available }: { available: boolean }) {
  return available ? (
    <Badge kind="positive" icon="check">
      Verfügbar
    </Badge>
  ) : (
    <Badge kind="neutral" icon="pause">
      Nicht verfügbar
    </Badge>
  );
}

export function LocomotivesPage() {
  const { locomotives, updateLocomotive, notify } = useDemo();
  const [editId, setEditId] = useState<string | null>(null);
  const editing = locomotives.find((l) => l.id === editId) ?? null;

  return (
    <>
      <PageHeader
        kicker="Fuhrpark"
        title="Lokomotiven"
        description="Eigene Loks mit Bild, gemessener Länge und Ausstattung. Ereignisse nutzen nur vorhandene Funktionen."
        actions={
          <Button
            variant="primary"
            icon="train"
            onClick={() => notify('Lok aus Bibliothek hinzufügen folgt in Phase 1.')}
          >
            Lok hinzufügen
          </Button>
        }
      />
      <div className="vehicle-grid vehicle-grid--locos">
        {locomotives.map((locomotive) => (
          <article
            key={locomotive.id}
            className={`vehicle-card${locomotive.available ? '' : ' is-off'}`}
          >
            <AssetImage
              path={locomotive.image}
              alt={`${locomotive.name} ${locomotive.operator}`}
              className="vehicle-card__image"
            />
            <div className="vehicle-card__body">
              <h2 className="vehicle-card__title">
                {locomotive.name} <span className="muted">{locomotive.operator}</span>
              </h2>
              <p className="small muted">{locomotive.kind}</p>
              <div className="feature-row" aria-label="Ausstattung">
                <span className={`feature${locomotive.sound ? ' is-on' : ''}`} title="Sound">
                  <Icon name="sound" size={16} /> Sound {locomotive.sound ? 'ja' : 'nein'}
                </span>
                <span className={`feature${locomotive.smoke ? ' is-on' : ''}`} title="Rauch">
                  <Icon name="smoke" size={16} /> Rauch {locomotive.smoke ? 'ja' : 'nein'}
                </span>
                <span className={`feature${locomotive.light ? ' is-on' : ''}`} title="Licht">
                  <Icon name="light" size={16} /> Licht {locomotive.light ? 'ja' : 'nein'}
                </span>
              </div>
              <p className="small">
                <LengthLabel id={locomotive.id} value={locomotive.measuredLengthMm} />
              </p>
              <div className="vehicle-card__footer">
                <AvailabilityBadge available={locomotive.available} />
                <Button size="small" icon="edit" onClick={() => setEditId(locomotive.id)}>
                  Bearbeiten
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <LocomotiveDialog
          locomotive={editing}
          onClose={() => setEditId(null)}
          onSave={(patch) => {
            updateLocomotive(editing.id, patch);
            setEditId(null);
            notify('Änderung übernommen (nur im Arbeitsspeicher).');
          }}
        />
      )}
    </>
  );
}

function LocomotiveDialog({
  locomotive,
  onClose,
  onSave,
}: {
  locomotive: Locomotive;
  onClose: () => void;
  onSave: (patch: Partial<Locomotive>) => void;
}) {
  const [draft, setDraft] = useState(locomotive);
  return (
    <Dialog
      open
      title={`${locomotive.name} bearbeiten`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button variant="primary" icon="check" onClick={() => onSave(draft)}>
            Speichern
          </Button>
        </>
      }
    >
      <AssetImage path={locomotive.image} alt="" className="dialog__image" />
      <Field label="Bezeichnung">
        {(id) => (
          <input
            id={id}
            className="input"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        )}
      </Field>
      <Field label="Bahnverwaltung / Betreiber">
        {(id) => (
          <input
            id={id}
            className="input"
            value={draft.operator}
            onChange={(e) => setDraft({ ...draft, operator: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Gemessene Länge über Puffer (mm)"
        hint="Ganzzahlig in mm. Leer = nicht vermessen; ohne Länge keine Längenprüfung."
      >
        {(id) => (
          <input
            id={id}
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            value={draft.measuredLengthMm ?? ''}
            onChange={(e) =>
              setDraft({
                ...draft,
                measuredLengthMm: e.target.value === '' ? null : Math.round(Number(e.target.value)),
              })
            }
          />
        )}
      </Field>
      <Toggle
        label="Sound"
        checked={draft.sound}
        onChange={(sound) => setDraft({ ...draft, sound })}
      />
      <Toggle
        label="Rauchgenerator"
        checked={draft.smoke}
        onChange={(smoke) => setDraft({ ...draft, smoke })}
      />
      <Toggle
        label="Beleuchtung"
        checked={draft.light}
        onChange={(light) => setDraft({ ...draft, light })}
      />
      <Toggle
        label="Verfügbar"
        description="Deaktivierte Loks bleiben im Bestand, werden aber nicht gezogen."
        checked={draft.available}
        onChange={(available) => setDraft({ ...draft, available })}
      />
    </Dialog>
  );
}

type AxleFilter = 'all' | '2' | '4';
type AvailabilityFilter = 'all' | 'available' | 'unavailable';

export function WagonsPage() {
  const { wagons, updateWagon, notify } = useDemo();
  const [axles, setAxles] = useState<AxleFilter>('all');
  const [availability, setAvailability] = useState<AvailabilityFilter>('all');
  const [type, setType] = useState('Alle');
  const [layout, setLayout] = useState<'cards' | 'list'>('cards');
  const [editId, setEditId] = useState<string | null>(null);
  const types = useMemo(() => ['Alle', ...new Set(wagons.map((w) => w.type))], [wagons]);
  const editing = wagons.find((w) => w.id === editId) ?? null;

  const filtered = wagons.filter(
    (wagon) =>
      (axles === 'all' || String(wagon.axles) === axles) &&
      (availability === 'all' || (availability === 'available') === wagon.available) &&
      (type === 'Alle' || wagon.type === type),
  );

  return (
    <>
      <PageHeader
        kicker="Fuhrpark"
        title="Güterwagen"
        description={`${wagons.length} Wagen · ${wagons.filter((w) => w.axles === 2).length} Zweiachser · ${wagons.filter((w) => w.available).length} verfügbar`}
        actions={
          <Button
            variant="primary"
            icon="wagon"
            onClick={() => notify('Wagen aus Bibliothek hinzufügen folgt in Phase 1.')}
          >
            Wagen hinzufügen
          </Button>
        }
      />
      <div className="filter-bar">
        <Segmented<AxleFilter>
          label="Achszahl"
          value={axles}
          onChange={setAxles}
          options={[
            { value: 'all', label: 'Alle Achsen' },
            { value: '2', label: '2-achsig' },
            { value: '4', label: '4-achsig' },
          ]}
        />
        <Segmented<AvailabilityFilter>
          label="Verfügbarkeit"
          value={availability}
          onChange={setAvailability}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'available', label: 'Verfügbar' },
            { value: 'unavailable', label: 'Abgestellt' },
          ]}
        />
        <label className="select-inline">
          <span>Bauart</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <Segmented<'cards' | 'list'>
          label="Darstellung"
          value={layout}
          onChange={setLayout}
          options={[
            { value: 'cards', label: 'Karten' },
            { value: 'list', label: 'Liste' },
          ]}
        />
      </div>

      {layout === 'cards' ? (
        <div className="vehicle-grid">
          {filtered.map((wagon) => (
            <article
              key={wagon.id}
              className={`vehicle-card vehicle-card--wagon${wagon.available ? '' : ' is-off'}`}
            >
              <AssetImage path={wagon.image} alt={wagon.name} className="vehicle-card__image" />
              <div className="vehicle-card__body">
                <h2 className="vehicle-card__title">
                  {wagon.name} <span className="muted">{wagon.number}</span>
                </h2>
                <div className="badge-row">
                  <Badge kind="wagon" icon="wagon">
                    {wagon.axles}-achsig
                  </Badge>
                  <Badge kind="neutral">{wagon.type}</Badge>
                </div>
                <p className="small">
                  Ladung: {wagon.cargo} ·{' '}
                  <LengthLabel id={wagon.id} value={wagon.measuredLengthMm} />
                </p>
                <div className="vehicle-card__footer">
                  <Toggle
                    label="Verfügbar"
                    checked={wagon.available}
                    onChange={(available) => updateWagon(wagon.id, { available })}
                  />
                  <Button
                    size="small"
                    variant="ghost"
                    icon="edit"
                    ariaLabel={`${wagon.name} ${wagon.number} bearbeiten`}
                    onClick={() => setEditId(wagon.id)}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="piece-table-wrap">
          <table className="piece-table">
            <thead>
              <tr>
                <th scope="col">Wagen</th>
                <th scope="col">Bauart</th>
                <th scope="col">Achsen</th>
                <th scope="col">Ladung</th>
                <th scope="col">Länge</th>
                <th scope="col">Verfügbar</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((wagon) => (
                <tr key={wagon.id}>
                  <td>
                    <button type="button" className="link-btn" onClick={() => setEditId(wagon.id)}>
                      {wagon.name} {wagon.number}
                    </button>
                  </td>
                  <td>{wagon.type}</td>
                  <td>{wagon.axles}</td>
                  <td>{wagon.cargo}</td>
                  <td>{wagon.measuredLengthMm ? `${wagon.measuredLengthMm} mm` : '–'}</td>
                  <td>
                    <input
                      type="checkbox"
                      checked={wagon.available}
                      onChange={(e) => updateWagon(wagon.id, { available: e.target.checked })}
                      aria-label={`${wagon.name} ${wagon.number} verfügbar`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length === 0 && <p className="muted">Kein Wagen entspricht den Filtern.</p>}

      {editing && (
        <WagonDialog
          wagon={editing}
          onClose={() => setEditId(null)}
          onSave={(patch) => {
            updateWagon(editing.id, patch);
            setEditId(null);
            notify('Änderung übernommen (nur im Arbeitsspeicher).');
          }}
        />
      )}
    </>
  );
}

function WagonDialog({
  wagon,
  onClose,
  onSave,
}: {
  wagon: Wagon;
  onClose: () => void;
  onSave: (patch: Partial<Wagon>) => void;
}) {
  const [draft, setDraft] = useState(wagon);
  return (
    <Dialog
      open
      title={`${wagon.name} ${wagon.number}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button variant="primary" icon="check" onClick={() => onSave(draft)}>
            Speichern
          </Button>
        </>
      }
    >
      <AssetImage path={wagon.image} alt="" className="dialog__image" />
      <Field label="Bezeichnung">
        {(id) => (
          <input
            id={id}
            className="input"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        )}
      </Field>
      <Field label="Wagennummer">
        {(id) => (
          <input
            id={id}
            className="input"
            value={draft.number}
            onChange={(e) => setDraft({ ...draft, number: e.target.value })}
          />
        )}
      </Field>
      <Field label="Ladung" hint="Im Grundspiel irrelevant; nur spezielle Aufträge nutzen sie.">
        {(id) => (
          <input
            id={id}
            className="input"
            value={draft.cargo}
            onChange={(e) => setDraft({ ...draft, cargo: e.target.value })}
          />
        )}
      </Field>
      <Field label="Gemessene Länge über Puffer (mm)" hint="Leer = nicht vermessen.">
        {(id) => (
          <input
            id={id}
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            value={draft.measuredLengthMm ?? ''}
            onChange={(e) =>
              setDraft({
                ...draft,
                measuredLengthMm: e.target.value === '' ? null : Math.round(Number(e.target.value)),
              })
            }
          />
        )}
      </Field>
      <Segmented<'2' | '4'>
        label="Achszahl"
        value={String(draft.axles) as '2' | '4'}
        onChange={(value) => setDraft({ ...draft, axles: value === '2' ? 2 : 4 })}
        options={[
          { value: '2', label: '2 Achsen' },
          { value: '4', label: '4 Achsen' },
        ]}
      />
      <Toggle
        label="Verfügbar"
        checked={draft.available}
        onChange={(available) => setDraft({ ...draft, available })}
      />
    </Dialog>
  );
}
