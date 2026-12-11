// Hash-Routing (wie GymTrack/Seedly): GitHub Pages kennt keine Server-Rewrites; #-Adressen
// überstehen Reload und Direktaufruf. Routen mit Parameter: /anlagen/<id>.
import type { IconName } from '../ui/assets';

export type Route =
  | { name: 'home' }
  | { name: 'layouts' }
  | { name: 'editor'; layoutId: string }
  | { name: 'example'; exampleId: string }
  | { name: 'fleet'; kind: 'locomotive' | 'wagon' }
  | { name: 'session' }
  | { name: 'sessionNew' }
  | { name: 'orders' }
  | { name: 'activeOrder' }
  | { name: 'history' }
  | { name: 'scenarios' }
  | { name: 'settings' }
  | { name: 'notFound' };

export type RouteName = Route['name'];

export interface NavItem {
  route: Route;
  label: string;
  /** Kurzform für die untere Navigation. */
  short: string;
  icon: IconName;
  matches: RouteName[];
  /** Nur Lokomotiven bzw. nur Wagen (Fuhrpark-Unterseiten). */
  kind?: 'locomotive' | 'wagon';
}

export const navItems: readonly NavItem[] = [
  { route: { name: 'home' }, label: 'Start', short: 'Start', icon: 'train', matches: ['home'] },
  {
    route: { name: 'session' },
    label: 'Betriebstag',
    short: 'Betrieb',
    icon: 'play',
    matches: ['session', 'sessionNew', 'orders', 'activeOrder', 'history', 'scenarios'],
  },
  {
    route: { name: 'layouts' },
    label: 'Anlagen',
    short: 'Anlagen',
    icon: 'position',
    matches: ['layouts', 'editor', 'example'],
  },
  {
    route: { name: 'fleet', kind: 'locomotive' },
    label: 'Lokomotiven',
    short: 'Loks',
    icon: 'train',
    matches: ['fleet'],
    kind: 'locomotive',
  },
  {
    route: { name: 'fleet', kind: 'wagon' },
    label: 'Güterwagen',
    short: 'Wagen',
    icon: 'wagon',
    matches: ['fleet'],
    kind: 'wagon',
  },
  {
    route: { name: 'settings' },
    label: 'Einstellungen',
    short: 'System',
    icon: 'settings',
    matches: ['settings'],
  },
];

/** Untere Navigation (Handy): Loks und Wagen als ein Eintrag „Fuhrpark“. */
export const bottomNavItems: readonly NavItem[] = navItems
  .filter((item) => item.kind !== 'wagon')
  .map((item): NavItem =>
    item.kind === 'locomotive'
      ? {
          route: item.route,
          label: 'Fuhrpark',
          short: 'Fuhrpark',
          icon: item.icon,
          matches: item.matches,
        }
      : item,
  );

const idPattern = '([A-Za-z0-9-]+)';

export function parseHash(hash: string): Route {
  const path = (hash.replace(/^#/, '').split('?')[0] || '/').replace(/(.)\/+$/, '$1');
  if (path === '/') return { name: 'home' };
  if (path === '/anlagen') return { name: 'layouts' };
  if (path === '/fuhrpark/loks') return { name: 'fleet', kind: 'locomotive' };
  if (path === '/fuhrpark/wagen') return { name: 'fleet', kind: 'wagon' };
  if (path === '/einstellungen') return { name: 'settings' };
  if (path === '/betriebstag') return { name: 'session' };
  if (path === '/betriebstag/neu') return { name: 'sessionNew' };
  if (path === '/betriebstag/auftraege') return { name: 'orders' };
  if (path === '/betriebstag/auftrag') return { name: 'activeOrder' };
  if (path === '/historie') return { name: 'history' };
  if (path === '/szenarien') return { name: 'scenarios' };
  const example = new RegExp(`^/anlagen/beispiel/${idPattern}$`).exec(path);
  if (example?.[1]) return { name: 'example', exampleId: example[1] };
  const editor = new RegExp(`^/anlagen/${idPattern}$`).exec(path);
  if (editor?.[1]) return { name: 'editor', layoutId: editor[1] };
  return { name: 'notFound' };
}

export function hrefFor(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'layouts':
      return '#/anlagen';
    case 'editor':
      return `#/anlagen/${route.layoutId}`;
    case 'example':
      return `#/anlagen/beispiel/${route.exampleId}`;
    case 'fleet':
      return route.kind === 'locomotive' ? '#/fuhrpark/loks' : '#/fuhrpark/wagen';
    case 'session':
      return '#/betriebstag';
    case 'sessionNew':
      return '#/betriebstag/neu';
    case 'orders':
      return '#/betriebstag/auftraege';
    case 'activeOrder':
      return '#/betriebstag/auftrag';
    case 'history':
      return '#/historie';
    case 'scenarios':
      return '#/szenarien';
    case 'settings':
      return '#/einstellungen';
    case 'notFound':
      return '#/';
  }
}

export function titleOf(route: Route): string {
  switch (route.name) {
    case 'home':
      return 'Start';
    case 'layouts':
      return 'Anlagen';
    case 'editor':
      return 'Gleisplaneditor';
    case 'example':
      return 'Beispielanlage';
    case 'fleet':
      return route.kind === 'locomotive' ? 'Lokomotiven' : 'Güterwagen';
    case 'session':
      return 'Betriebstag';
    case 'sessionNew':
      return 'Neuer Betriebstag';
    case 'orders':
      return 'Aufträge';
    case 'activeOrder':
      return 'Gewählter Auftrag';
    case 'history':
      return 'Historie';
    case 'scenarios':
      return 'Szenarien';
    case 'settings':
      return 'Einstellungen';
    case 'notFound':
      return 'Nicht gefunden';
  }
}

export function parentOf(route: Route): Route | null {
  switch (route.name) {
    case 'home':
      return null;
    case 'editor':
    case 'example':
      return { name: 'layouts' };
    case 'sessionNew':
    case 'orders':
      return { name: 'session' };
    case 'activeOrder':
      return { name: 'orders' };
    default:
      return { name: 'home' };
  }
}
