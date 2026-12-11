import { trackTypeLabels, type TrackSystem } from '../../domain/track/catalog';
import type { LayoutContent } from '../../domain/track/layout';
import { catalogItemOf } from '../../domain/track/placement';

/**
 * Tabellarische Alternative zur Zeichenfläche (Tastatur und Bildschirmleser): alle Gleise mit
 * Artikel, Lage und Verbindungen; Auswahl öffnet den Inspector.
 */
export function PieceList({
  content,
  system,
  selectedIds,
  onSelect,
}: {
  content: LayoutContent;
  system: TrackSystem;
  selectedIds: readonly string[];
  onSelect: (pieceId: string) => void;
}) {
  return (
    <div className="piece-table-wrap">
      <table className="piece-table">
        <caption className="visually-hidden">Gleisliste</caption>
        <thead>
          <tr>
            <th scope="col">Nr.</th>
            <th scope="col">Artikel</th>
            <th scope="col">Lage (mm, °)</th>
            <th scope="col">Verbunden mit</th>
          </tr>
        </thead>
        <tbody>
          {content.pieces.map((piece) => {
            const item = catalogItemOf(piece, system);
            const partners = content.connections.flatMap((connection) =>
              connection.a.pieceId === piece.id
                ? [connection.b.pieceId]
                : connection.b.pieceId === piece.id
                  ? [connection.a.pieceId]
                  : [],
            );
            const selected = selectedIds.includes(piece.id);
            return (
              <tr key={piece.id} className={selected ? 'is-selected' : undefined}>
                <th scope="row">
                  <button
                    type="button"
                    className="link-btn"
                    aria-pressed={selected}
                    onClick={() => onSelect(piece.id)}
                  >
                    {piece.id}
                  </button>
                </th>
                <td>
                  {piece.articleNumber}
                  <span className="small muted">
                    {' '}
                    {item ? trackTypeLabels[item.type] : 'unbekannt'}
                  </span>
                </td>
                <td className="numeric">
                  {Math.round(piece.x)}, {Math.round(piece.y)},{' '}
                  {Math.round(piece.rotationDeg * 10) / 10}°
                </td>
                <td>{partners.length ? partners.join(', ') : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
