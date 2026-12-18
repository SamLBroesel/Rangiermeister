import { useState } from 'react';
import { notifyError } from '../../app/toasts';
import {
  couplingLabels,
  couplingTypes,
  locomotiveTypeSuggestions,
  vehicleDataSchema,
  wagonTypeSuggestions,
  type CouplingType,
  type VehicleData,
} from '../../domain/fleet/vehicle';
import { repository } from '../../storage/instance';
import { Button, Dialog, Field, Toggle } from '../../ui/components';
import { VehicleImage } from '../../ui/VehicleImage';

/** Bearbeiten eines Fahrzeugs (neu oder vorhanden). Speichert erst nach Prüfung der Eingaben. */
export function VehicleDialog({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  initial: VehicleData;
  onSave: (data: VehicleData) => Promise<void>;
  onClose: () => void;
}) {
  const [data, setData] = useState<VehicleData>(initial);
  const [lengthText, setLengthText] = useState(initial.measuredLengthMm?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof VehicleData>(key: K, value: VehicleData[K]) =>
    setData((current) => ({ ...current, [key]: value }));

  const length = lengthText.trim() === '' ? null : Number(lengthText.replace(',', '.'));
  const candidate = { ...data, name: data.name.trim(), measuredLengthMm: length };
  const parsed = vehicleDataSchema.safeParse(candidate);
  const errors = new Map<string, string>();
  if (!parsed.success)
    for (const issue of parsed.error.issues) errors.set(String(issue.path[0]), issue.message);
  const isLoco = data.kind === 'locomotive';
  const typeSuggestions = isLoco ? locomotiveTypeSuggestions : wagonTypeSuggestions;

  const uploadImage = async (file: File | undefined) => {
    if (!file) return;
    try {
      const assetId = await repository.putImage(file);
      set('image', { kind: 'asset', assetId });
    } catch (error) {
      notifyError(error);
    }
  };

  const save = async () => {
    if (!parsed.success) return;
    setBusy(true);
    try {
      await onSave(parsed.data as VehicleData);
      onClose();
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={!parsed.success || busy} onClick={() => void save()}>
            Speichern
          </Button>
        </>
      }
    >
      <div className="vehicle-form">
        <div className="vehicle-form__image">
          <VehicleImage
            image={data.image}
            alt={data.name || 'Fahrzeug'}
            className="dialog__image"
          />
          <label className="btn btn--secondary btn--small file-button">
            <span>Eigenes Foto …</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="visually-hidden"
              onChange={(event) => void uploadImage(event.target.files?.[0])}
            />
          </label>
          <span className="field__hint">
            PNG, JPEG oder WebP bis 8 MB; bleibt auf diesem Gerät.
          </span>
        </div>
        <Field label="Bezeichnung" hint={errors.get('name')}>
          {(id) => (
            <input
              id={id}
              className="input"
              value={data.name}
              maxLength={80}
              onChange={(event) => set('name', event.target.value)}
            />
          )}
        </Field>
        <div className="form-row">
          <Field label="Nummer / Kennung">
            {(id) => (
              <input
                id={id}
                className="input"
                value={data.number}
                maxLength={40}
                onChange={(event) => set('number', event.target.value)}
              />
            )}
          </Field>
          <Field label="Bahngesellschaft">
            {(id) => (
              <input
                id={id}
                className="input"
                value={data.operator}
                maxLength={40}
                onChange={(event) => set('operator', event.target.value)}
              />
            )}
          </Field>
          {isLoco && (
            <Field
              label="Baujahr (Vorbild)"
              hint={errors.get('buildYear') ?? 'Für Oldtimer-Treffen und Modernisierung.'}
            >
              {(id) => (
                <input
                  id={id}
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={1800}
                  max={2100}
                  value={data.buildYear ?? ''}
                  onChange={(event) =>
                    set(
                      'buildYear',
                      event.target.value === '' ? null : Math.round(Number(event.target.value)),
                    )
                  }
                />
              )}
            </Field>
          )}
        </div>
        <div className="form-row">
          <Field label="Hersteller" hint={errors.get('manufacturer')}>
            {(id) => (
              <input
                id={id}
                className="input"
                value={data.manufacturer}
                maxLength={60}
                onChange={(event) => set('manufacturer', event.target.value)}
              />
            )}
          </Field>
          <Field label="Artikelnummer" hint={errors.get('articleNumber')}>
            {(id) => (
              <input
                id={id}
                className="input"
                value={data.articleNumber}
                maxLength={40}
                onChange={(event) => set('articleNumber', event.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="form-row">
          <Field label="Bauart">
            {(id) => (
              <>
                <input
                  id={id}
                  className="input"
                  list={`${id}-list`}
                  value={data.vehicleType}
                  maxLength={40}
                  onChange={(event) => set('vehicleType', event.target.value)}
                />
                <datalist id={`${id}-list`}>
                  {typeSuggestions.map((entry) => (
                    <option key={entry} value={entry} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="Achsen" hint={errors.get('axles')}>
            {(id) => (
              <select
                id={id}
                className="input"
                value={data.axles ?? ''}
                onChange={(event) =>
                  set('axles', event.target.value === '' ? null : Number(event.target.value))
                }
              >
                <option value="">unbekannt</option>
                {[2, 3, 4, 5, 6, 8].map((axles) => (
                  <option key={axles} value={axles}>
                    {axles}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="form-row">
          <Field
            label="Länge über Puffer (mm)"
            hint={
              errors.get('measuredLengthMm') ??
              (length === null
                ? 'Noch nicht vermessen – für Aufträge später nötig.'
                : 'Selbst gemessen, ganze Millimeter.')
            }
          >
            {(id) => (
              <input
                id={id}
                className="input"
                inputMode="numeric"
                value={lengthText}
                onChange={(event) => setLengthText(event.target.value)}
              />
            )}
          </Field>
          <Field label="Kupplung">
            {(id) => (
              <select
                id={id}
                className="input"
                value={data.coupling}
                onChange={(event) => set('coupling', event.target.value as CouplingType)}
              >
                {couplingTypes.map((type) => (
                  <option key={type} value={type}>
                    {couplingLabels[type]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {!isLoco && (
          <Field label="Ladung">
            {(id) => (
              <input
                id={id}
                className="input"
                value={data.cargo}
                maxLength={40}
                onChange={(event) => set('cargo', event.target.value)}
              />
            )}
          </Field>
        )}
        {isLoco && (
          <div className="toggle-group">
            <Toggle label="Licht" checked={data.light} onChange={(value) => set('light', value)} />
            <Toggle label="Sound" checked={data.sound} onChange={(value) => set('sound', value)} />
            <Toggle label="Rauch" checked={data.smoke} onChange={(value) => set('smoke', value)} />
            <Toggle
              label="Digitalkupplung"
              description="Kupplung digital schaltbar (unabhängig von der Kupplungsart oben)."
              checked={data.digitalCoupling}
              onChange={(value) => set('digitalCoupling', value)}
            />
          </div>
        )}
        <Toggle
          label="Einsatzbereit"
          description="Nicht einsatzbereite Fahrzeuge werden später bei der Aufstellung nicht angeboten."
          checked={data.available}
          onChange={(value) => set('available', value)}
        />
        <Field label="Notizen">
          {(id) => (
            <textarea
              id={id}
              className="input"
              rows={2}
              maxLength={500}
              value={data.notes}
              onChange={(event) => set('notes', event.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
