import type { ReactNode } from 'react';
import { assetUrl } from '../assets';
import { useDemo } from '../app/DemoContext';
import { navigate, navigateBack } from '../app/navigation';
import { applyUpdate, dismissUpdate, useNeedRefresh } from '../app/pwa';
import { routes, type KnownRoute, type RouteName } from '../app/router';
import { useTheme } from '../app/theme';
import { Button, Icon } from './ui';

const sidebarGroups: { title: string | null; items: KnownRoute[] }[] = [
  { title: null, items: ['home'] },
  { title: 'Betrieb', items: ['sessionNew', 'session', 'orders', 'activeOrder'] },
  {
    title: 'Anlage & Fuhrpark',
    items: ['layouts', 'editor', 'locomotives', 'wagons', 'locations'],
  },
  { title: 'Regeln', items: ['modes', 'traits', 'events'] },
  { title: 'System', items: ['settings'] },
];

/** Untere Navigation (Smartphone/Tablet): fünf Hauptbereiche, Rest unter „Mehr“. */
const bottomItems: { route: KnownRoute; label: string; matches: RouteName[] }[] = [
  { route: 'home', label: 'Start', matches: ['home'] },
  {
    route: 'session',
    label: 'Betrieb',
    matches: ['session', 'sessionNew', 'orders', 'activeOrder'],
  },
  { route: 'layouts', label: 'Anlagen', matches: ['layouts', 'editor', 'locations'] },
  { route: 'wagons', label: 'Fuhrpark', matches: ['wagons', 'locomotives'] },
  { route: 'more', label: 'Mehr', matches: ['more', 'settings', 'traits', 'events', 'modes'] },
];

function ThemeSwitch() {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      className="theme-switch"
      onClick={toggleTheme}
      aria-label={dark ? 'Pergamentmodus (hell) aktivieren' : 'Nachtmodus (dunkel) aktivieren'}
      title={dark ? 'Pergamentmodus' : 'Nachtmodus'}
    >
      <Icon name={dark ? 'light' : 'moon'} size={20} />
      <span className="theme-switch__label">{dark ? 'Pergament' : 'Nacht'}</span>
    </button>
  );
}

function ActiveOrderChip() {
  const { activeOrder } = useDemo();
  if (!activeOrder) return null;
  return (
    <button type="button" className="active-order-chip" onClick={() => navigate('activeOrder')}>
      <Icon name="switch" size={18} />
      <span>
        Auftrag {String(activeOrder.order.number).padStart(3, '0')}
        <span className="active-order-chip__state">
          {activeOrder.phase === 'running' ? ' · läuft' : ' · gewählt'}
        </span>
      </span>
    </button>
  );
}

function UpdateBanner() {
  const needRefresh = useNeedRefresh();
  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status">
      <span>
        Eine neue Version ist verfügbar. Ein laufender Auftrag sollte vorher abgeschlossen sein.
      </span>
      <Button variant="primary" size="small" onClick={() => void applyUpdate()}>
        Aktualisieren
      </Button>
      <Button variant="ghost" size="small" onClick={dismissUpdate}>
        Später
      </Button>
    </div>
  );
}

function Toasts() {
  const { toasts } = useDemo();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className="toast">
          {toast.message}
        </div>
      ))}
    </div>
  );
}

export function AppShell({ route, children }: { route: RouteName; children: ReactNode }) {
  const { activeOrder } = useDemo();
  const info = route === 'notFound' ? null : routes[route];
  const showBack = route !== 'home' && route !== 'notFound';
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Zum Inhalt springen
      </a>
      <aside className="sidebar" aria-label="Hauptnavigation">
        <a className="sidebar__brand" href="#/" aria-label="Rangiermeister – Start">
          <img src={assetUrl('logos/wordmark.webp')} alt="Rangiermeister" />
        </a>
        <nav>
          {sidebarGroups.map((group) => (
            <div key={group.title ?? 'start'} className="sidebar__group">
              {group.title && <span className="sidebar__group-title">{group.title}</span>}
              {group.items.map((item) => (
                <a
                  key={item}
                  href={`#${routes[item].path}`}
                  className={`sidebar__link${route === item ? ' is-active' : ''}`}
                  aria-current={route === item ? 'page' : undefined}
                >
                  <Icon name={routes[item].icon} size={18} />
                  <span>{routes[item].title}</span>
                  {item === 'activeOrder' && activeOrder && (
                    <span className="sidebar__dot" aria-label="aktiv" />
                  )}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <p className="sidebar__footer">Phase 0 · Design-Dummy</p>
      </aside>

      <div className="shell__main">
        <header className="topbar">
          {showBack ? (
            <button
              type="button"
              className="topbar__back"
              onClick={navigateBack}
              aria-label="Zurück"
            >
              <span aria-hidden="true">‹</span>
            </button>
          ) : (
            <img className="topbar__icon" src={assetUrl('app-icons/icon-48.png')} alt="" />
          )}
          <span className="topbar__title">
            {info && route !== 'home' ? info.title : 'Rangiermeister'}
          </span>
          <span className="topbar__phase" title="Interaktiver Design-Dummy mit Beispieldaten">
            Phase 0 · Demo
          </span>
          <div className="topbar__actions">
            <ActiveOrderChip />
            <ThemeSwitch />
          </div>
        </header>
        <UpdateBanner />
        <main id="main" className="content" tabIndex={-1}>
          {children}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Hauptbereiche">
        {bottomItems.map((item) => {
          const active = item.matches.includes(route);
          return (
            <a
              key={item.route}
              href={`#${routes[item.route].path}`}
              className={`bottom-nav__item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon name={routes[item.route].icon} size={22} />
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>
      <Toasts />
    </div>
  );
}

export function PageHeader({
  title,
  kicker,
  description,
  actions,
}: {
  title: string;
  kicker?: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        {kicker && <span className="page-header__kicker">{kicker}</span>}
        <h1>{title}</h1>
        {description && <p className="page-header__description">{description}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </div>
  );
}
