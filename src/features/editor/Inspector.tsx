import { trackTypeLabels, isVerifiedGeometry, type TrackSystem } from '../../domain/track/catalog';
import { samePort, type LayoutContent, type PortRef } from '../../domain/track/layout';
import { catalogItemOf, linkedPortKeys } from '../../domain/track/placement';
import { Badge, Button } from '../../ui/components';

function partnerOf(content: LayoutContent, ref: PortRef): PortRef | null {
  for (const { a, b } of content.connections) {
    if (samePort(a, ref)) return b;
    if (samePort(b, ref)) return a;
  }
  return null;
}

export interface InspectorActions {
  rotate: (deltaDeg: number) => void;
  reattach: () => void;
  detach: () => void;
  remove: () => void;
  setClearance: (value: number) => void;
  chooseAttach: (port: PortRef) => void;
  select: (pieceId: string) => void;
}

/** Eigenschaften des gewählten Gleisstücks; ohne Auswahl eine kurze Bedienhilfe. */
export function Inspector({
  content,
  system,
  selectedIds,
  attachPort,
  readOnly,
  canReattach,
  actions,
}: {
  content: LayoutContent;
  system: TrackSystem;
  selectedIds: readonly string[];
  attachPort: PortRef | null;
  readOnly: boolean;
  canReattach: boolean;
  actions: InspectorActions;
}) {
  const pieces = content.pieces.filter((piece) => selectedIds.includes(piece.id));
  if (pieces.length === 0) {
    return (
      <aside className="inspector" aria-label="Inspector">
        <h2 className="inspector__title">Inspector</h2>
        <p className="small muted">
          Gleis antippen zum Auswählen, ziehen zum Verschieben (verbundene Gleise bewegen sich mit
          und rasten an offenen Anschlüssen ein). Offenen Anschluss antippen, dann ein Gleis aus der
          Bibliothek wählen. Tastatur: Pfeile verschieben, R dreht, Entf entfernt, Strg+Z.
        </p>
      </aside>
    );
  }
  if (pieces.length > 1) {
    return (
      <aside className="inspector" aria-label="Inspector">
        <h2 className="inspector__title">{pieces.length} Gleise gewählt</h2>
        <p className="small">{pieces.map((piece) => piece.id).join(', ')}</p>
        {!readOnly && (
          <div className="button-row">
            <Button size="small" onClick={() => actions.rotate(-15)}>
              ⟲ 15°
            </Button>
            <Button size="small" onClick={() => actions.rotate(15)}>
              ⟳ 15°
            </Button>
            <Button size="small" variant="danger" icon="close" onClick={actions.remove}>
              Entfernen
            </Button>
          </div>
        )}
      </aside>
    );
  }
  const [piece] = pieces;
  if (!piece) return null;
  const item = catalogItemOf(piece, system);
  const linked = linkedPortKeys(content);
  const ports = piece.derivedPorts?.ports ?? item?.connections ?? [];
  const location = content.locations.find((entry) => entry.pieceIds.includes(piece.id));
  const verified = item ? isVerifiedGeometry(item) && !piece.derivedPorts : false;
  return (
    <aside className="inspector" aria-label="Inspector">
      <h2 className="inspector__title">
        {piece.id} · {item?.articleNumber ?? piece.articleNumber}
      </h2>
      <dl className="props">
        <dt>Artikel</dt>
        <dd>{item ? `${item.name} (${trackTypeLabels[item.type]})` : 'Nicht im Katalog'}</dd>
        {item && item.routes.length > 0 && !piece.derivedPorts && (
          <>
            <dt>Fahrwege</dt>
            <dd>
              {item.routes
                .map(
                  (route) =>
                    `${route.fromPort}–${route.toPort} ${Math.round(route.lengthMm * 10) / 10} mm${route.requiredState ? ` (${route.requiredState})` : ''}`,
                )
                .join(', ')}
            </dd>
          </>
        )}
        <dt>Geometrie</dt>
        <dd>
          {verified ? (
            <Badge kind="positive" icon="check">
              {item?.geometryStatus === 'derived' ? 'Abgeleitet, freigegeben' : 'Nenngeometrie'}
            </Badge>
          ) : (
            <Badge kind="negative" icon="negative">
              {piece.derivedPorts ? `Hypothese: ${piece.derivedPorts.source}` : 'Nicht freigegeben'}
            </Badge>
          )}
        </dd>
        <dt>Drehung</dt>
        <dd>{Math.round(piece.rotationDeg * 10) / 10}°</dd>
        <dt>Anschlüsse</dt>
        <dd>
          <ul className="inspector__ports">
            {ports.map((port) => {
              const ref = { pieceId: piece.id, portId: port.id };
              const partner = partnerOf(content, ref);
              if (port.connectable === false)
                return <li key={port.id}>{port.id}: Prellbock-Ende</li>;
              if (partner) {
                return (
                  <li key={port.id}>
                    {port.id} →{' '}
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => actions.select(partner.pieceId)}
                    >
                      {partner.pieceId}/{partner.portId}
                    </button>
                  </li>
                );
              }
              const isAttach = attachPort ? samePort(attachPort, ref) : false;
              return (
                <li key={port.id}>
                  {port.id}: offen{' '}
                  {!readOnly && !linked.has(`${piece.id}:${port.id}`) && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => actions.chooseAttach(ref)}
                      aria-pressed={isAttach}
                    >
                      {isAttach ? 'Ansatzpunkt ✓' : 'hier ansetzen'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </dd>
        <dt>Standort</dt>
        <dd>{location ? location.name : '–'}</dd>
      </dl>
      <label className="field">
        <span className="field__label">Freihaltebereich (mm)</span>
        <input
          type="number"
          className="input"
          min={0}
          max={500}
          step={1}
          value={piece.clearanceMm}
          disabled={readOnly}
          onChange={(event) => {
            const value = Math.max(0, Math.min(500, Math.round(Number(event.target.value) || 0)));
            actions.setClearance(value);
          }}
        />
        <span className="field__hint">
          Grenzzeichen bzw. Sicherheitsabstand; mindert später die nutzbare Länge.
        </span>
      </label>
      {!readOnly && (
        <div className="button-row">
          <Button
            size="small"
            onClick={() => actions.rotate(-15)}
            title="Mit verbundenen Gleisen 15° gegen den Uhrzeigersinn drehen"
          >
            ⟲ 15°
          </Button>
          <Button
            size="small"
            onClick={() => actions.rotate(15)}
            title="Mit verbundenen Gleisen 15° im Uhrzeigersinn drehen"
          >
            ⟳ 15°
          </Button>
          <Button size="small" onClick={() => actions.rotate(180)}>
            180°
          </Button>
          {canReattach && (
            <Button
              size="small"
              icon="switch"
              onClick={actions.reattach}
              title="Mit dem nächsten Anschluss ansetzen"
            >
              Anderer Anschluss
            </Button>
          )}
          <Button size="small" onClick={actions.detach} title="Verbindungen zu den Nachbarn lösen">
            Lösen
          </Button>
          <Button size="small" variant="danger" icon="close" onClick={actions.remove}>
            Entfernen
          </Button>
        </div>
      )}
    </aside>
  );
}
