import { navigate } from '../../app/navigation';
import { hrefFor, type Route } from '../../app/router';
import { repository, sessionRepository, useLiveQuery } from '../../storage/instance';
import { assetUrl } from '../../ui/assets';
import { Button, Notice } from '../../ui/components';

const tiles: { route: Route; title: string; image: string }[] = [
  { route: { name: 'layouts' }, title: 'Anlagen', image: 'icons/standort.webp' },
  { route: { name: 'fleet', kind: 'locomotive' }, title: 'Lokomotiven', image: 'icons/lok.webp' },
  { route: { name: 'fleet', kind: 'wagon' }, title: 'Güterwagen', image: 'icons/wagen.webp' },
  { route: { name: 'scenarios' }, title: 'Szenarien', image: 'icons/auftrag.webp' },
  { route: { name: 'history' }, title: 'Historie', image: 'icons/ereignis.webp' },
  { route: { name: 'settings' }, title: 'Einstellungen', image: 'icons/plakette.webp' },
];

export function HomePage() {
  const counts = useLiveQuery(async () => {
    const [layouts, vehicles] = await Promise.all([
      repository.listLayouts(),
      repository.listVehicles(),
    ]);
    return {
      layouts: layouts.length,
      released: layouts.filter((layout) => layout.status === 'released').length,
      locomotives: vehicles.filter((vehicle) => vehicle.kind === 'locomotive').length,
      wagons: vehicles.filter((vehicle) => vehicle.kind === 'wagon').length,
    };
  }, 'home-counts');
  const value = counts.status === 'ready' ? counts.value : null;
  const current = useLiveQuery(() => sessionRepository.currentSession(), 'home-session');
  const session = current.status === 'ready' ? current.value : undefined;
  const texts: Record<string, string> = {
    Anlagen: value
      ? `${value.layouts} eigene, ${value.released} freigegeben`
      : 'Gleispläne verwalten',
    Lokomotiven: value ? `${value.locomotives} im Fuhrpark` : 'Eigene Loks',
    Güterwagen: value ? `${value.wagons} im Fuhrpark` : 'Eigene Wagen',
    Szenarien: 'Feste Startlagen und Kampagnen',
    Historie: 'Betriebstage, Aufträge, Ereignisse',
    Einstellungen: 'Darstellung, Dropbox, Speicher',
  };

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
            {session ? (
              <Button
                variant="primary"
                size="large"
                icon="play"
                onClick={() => navigate({ name: 'session' })}
              >
                {session.status === 'setup' ? 'Aufstellung fortsetzen' : 'Betriebstag fortsetzen'}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="large"
                icon="play"
                onClick={() => navigate({ name: 'sessionNew' })}
              >
                Neuen Betriebstag starten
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

      <div className="tile-grid">
        {tiles.map((tile) => (
          <a key={tile.title} className="menu-tile" href={hrefFor(tile.route)}>
            <img src={assetUrl(tile.image)} alt="" className="menu-tile__image" loading="lazy" />
            <span className="menu-tile__title">{tile.title}</span>
            <span className="menu-tile__text">{texts[tile.title]}</span>
          </a>
        ))}
      </div>

      <Notice title="Ausbaustand">
        Anlagen, Fuhrpark und Betriebstage werden lokal auf diesem Gerät gespeichert. Aufstellung
        und Wiederaufnahme sind verfügbar; Aufträge mit Lösungsnachweis folgen in der nächsten
        Ausbaustufe.
      </Notice>
    </div>
  );
}
