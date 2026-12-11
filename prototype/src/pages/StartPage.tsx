import { assetUrl } from '../assets';
import { useDemo } from '../app/DemoContext';
import { navigate } from '../app/navigation';
import { routes, type KnownRoute } from '../app/router';
import { Button, Icon, Panel } from '../components/ui';

const tiles: { route: KnownRoute; text: string; image: string }[] = [
  { route: 'layouts', text: 'Anlagen und Gleisplan', image: 'icons/standort.webp' },
  { route: 'locomotives', text: 'Loks deines Fuhrparks', image: 'icons/lok.webp' },
  { route: 'wagons', text: 'Güterwagen und Ladung', image: 'icons/wagen.webp' },
  { route: 'traits', text: '18 Lokeigenschaften', image: 'icons/eigenschaft.webp' },
  { route: 'events', text: 'Ereignisse & Bedingungen', image: 'icons/ereignis.webp' },
  { route: 'modes', text: 'Solo bis Kampagne', image: 'icons/plakette.webp' },
];

export function StartPage() {
  const { session, activeOrder, locomotives } = useDemo();
  return (
    <div className="start">
      <section className="hero">
        <div className="hero__text">
          <span className="hero__kicker">Rangiermeister</span>
          <h1 className="hero__claim historic">Dein Bahnhof. Dein Betriebstag.</h1>
          <p className="hero__lead">
            Lösbare Rangieraufträge für deine reale Modellbahn. Du fährst und kuppelst selbst – die
            App führt den bestätigten Anlagenzustand.
          </p>
          <div className="hero__actions">
            <Button
              variant="primary"
              size="large"
              icon="play"
              onClick={() => navigate('sessionNew')}
            >
              Neuen Betriebstag starten
            </Button>
            {session && (
              <Button
                size="large"
                icon="history"
                onClick={() => navigate(activeOrder ? 'activeOrder' : 'session')}
              >
                Betriebstag fortsetzen
              </Button>
            )}
          </div>
        </div>
        <img
          className="hero__motif"
          src={assetUrl('logos/titelmotiv.webp')}
          alt="Titelmotiv: Rangierer mit Signalkelle vor Stellwerk und Dampflok"
        />
      </section>

      {session && (
        <Panel
          framed
          title="Laufender Betriebstag"
          actions={<span className="muted small">seit {session.startedAt} Uhr</span>}
        >
          <div className="resume">
            <div className="resume__facts">
              <span>
                <strong>{session.layoutName}</strong>
              </span>
              <span>{session.completedOrders} Aufträge erledigt</span>
              <span>
                {session.locomotives
                  .map((entry) => locomotives.find((l) => l.id === entry.locomotiveId)?.name)
                  .join(' · ')}
              </span>
              {session.settings.mode === 'alternating' && (
                <span>
                  Am Zug: <strong>{session.settings.players[session.activePlayerIndex]}</strong>
                </span>
              )}
            </div>
            <Button
              variant="primary"
              icon={activeOrder ? 'switch' : 'order'}
              onClick={() => navigate(activeOrder ? 'activeOrder' : 'orders')}
            >
              {activeOrder
                ? `Auftrag ${String(activeOrder.order.number).padStart(3, '0')} öffnen`
                : 'Nächsten Auftrag wählen'}
            </Button>
          </div>
        </Panel>
      )}

      <div className="tile-grid">
        {tiles.map((tile) => (
          <a key={tile.route} className="menu-tile" href={`#${routes[tile.route].path}`}>
            <img src={assetUrl(tile.image)} alt="" className="menu-tile__image" loading="lazy" />
            <span className="menu-tile__title">{routes[tile.route].title}</span>
            <span className="menu-tile__text">{tile.text}</span>
          </a>
        ))}
      </div>

      <p className="start__footnote small muted">
        <Icon name="help" size={16} /> Phase 0: interaktiver Design-Dummy mit Beispieldaten. Nichts
        wird gespeichert, Aufträge sind simuliert und nicht solvergeprüft.
      </p>
    </div>
  );
}
