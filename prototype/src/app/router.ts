// Hash-Routing (wie GymTrack/Seedly): GitHub Pages kennt keine Server-Rewrites; #-Adressen überstehen
// Reload und Direktaufruf ohne 404.
import type { IconName } from '../assets';

export type RouteName =
  | 'home'
  | 'sessionNew'
  | 'session'
  | 'orders'
  | 'activeOrder'
  | 'layouts'
  | 'editor'
  | 'locomotives'
  | 'wagons'
  | 'locations'
  | 'traits'
  | 'events'
  | 'modes'
  | 'settings'
  | 'more'
  | 'notFound';

export type KnownRoute = Exclude<RouteName, 'notFound'>;

export interface RouteInfo {
  path: string;
  title: string;
  parent: KnownRoute | null;
  icon: IconName;
  group: 'Betrieb' | 'Anlage & Fuhrpark' | 'Regeln' | 'System' | null;
}

export const routes: Record<KnownRoute, RouteInfo> = {
  home: { path: '/', title: 'Start', parent: null, icon: 'train', group: null },
  sessionNew: {
    path: '/betriebstag/neu',
    title: 'Neuer Betriebstag',
    parent: 'home',
    icon: 'play',
    group: 'Betrieb',
  },
  session: {
    path: '/betriebstag',
    title: 'Betriebstag',
    parent: 'home',
    icon: 'history',
    group: 'Betrieb',
  },
  orders: {
    path: '/betriebstag/auftraege',
    title: 'Aufträge',
    parent: 'session',
    icon: 'order',
    group: 'Betrieb',
  },
  activeOrder: {
    path: '/betriebstag/auftrag',
    title: 'Aktiver Auftrag',
    parent: 'session',
    icon: 'switch',
    group: 'Betrieb',
  },
  layouts: {
    path: '/anlagen',
    title: 'Anlagen',
    parent: 'home',
    icon: 'position',
    group: 'Anlage & Fuhrpark',
  },
  editor: {
    path: '/anlagen/editor',
    title: 'Gleisplaneditor',
    parent: 'layouts',
    icon: 'edit',
    group: 'Anlage & Fuhrpark',
  },
  locomotives: {
    path: '/fuhrpark/loks',
    title: 'Lokomotiven',
    parent: 'home',
    icon: 'train',
    group: 'Anlage & Fuhrpark',
  },
  wagons: {
    path: '/fuhrpark/wagen',
    title: 'Güterwagen',
    parent: 'home',
    icon: 'wagon',
    group: 'Anlage & Fuhrpark',
  },
  locations: {
    path: '/standorte',
    title: 'Standorte',
    parent: 'home',
    icon: 'location',
    group: 'Anlage & Fuhrpark',
  },
  traits: {
    path: '/regeln/lokeigenschaften',
    title: 'Lokeigenschaften',
    parent: 'home',
    icon: 'positive',
    group: 'Regeln',
  },
  events: {
    path: '/regeln/ereignisse',
    title: 'Ereignisse',
    parent: 'home',
    icon: 'light',
    group: 'Regeln',
  },
  modes: {
    path: '/regeln/spielmodi',
    title: 'Spielmodi',
    parent: 'home',
    icon: 'users',
    group: 'Regeln',
  },
  settings: {
    path: '/einstellungen',
    title: 'Einstellungen',
    parent: 'home',
    icon: 'settings',
    group: 'System',
  },
  more: { path: '/mehr', title: 'Mehr', parent: 'home', icon: 'help', group: null },
};

export function parseHash(hash: string): RouteName {
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path;
  const match = (Object.keys(routes) as KnownRoute[]).find(
    (name) => routes[name].path === normalized,
  );
  return match ?? 'notFound';
}

export function hrefFor(route: KnownRoute): string {
  return `#${routes[route].path}`;
}

export function parentOf(route: RouteName): KnownRoute | null {
  return route === 'notFound' ? 'home' : routes[route].parent;
}
