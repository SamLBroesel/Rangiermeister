import { hrefFor, type Route } from '../../app/router';
import { repository, useLiveQuery } from '../../storage/instance';
import { assetUrl } from '../../ui/assets';
import { Notice } from '../../ui/components';

const tiles: { route: Route; title: string; image: string }[] = [
  { route: { name: 'layouts' }, title: 'Anlagen', image: 'icons/standort.webp' },
  { route: { name: 'fleet', kind: 'locomotive' }, title: 'Lokomotiven', image: 'icons/lok.webp' },
  { route: { name: 'fleet', kind: 'wagon' }, title: 'Güterwagen', image: 'icons/wagen.webp' },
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
  const texts: Record<string, string> = {
    Anlagen: value
      ? `${value.layouts} eigene, ${value.released} freigegeben`
      : 'Gleispläne verwalten',
    Lokomotiven: value ? `${value.locomotives} im Fuhrpark` : 'Eigene Loks',
    Güterwagen: value ? `${value.wagons} im Fuhrpark` : 'Eigene Wagen',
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

      <Notice title="Aufbau der Grundlagen">
        Anlagen und Fuhrpark werden lokal auf diesem Gerät gespeichert. Der Spielbetrieb mit
        Aufstellung und Aufträgen folgt in den nächsten Ausbaustufen.
      </Notice>
    </div>
  );
}
