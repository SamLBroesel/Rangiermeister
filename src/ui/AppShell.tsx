import { useEffect, useState, type ReactNode } from 'react';
import { navigateBack } from '../app/navigation';
import { applyUpdate, dismissUpdate, useNeedRefresh } from '../app/pwa';
import { bottomNavItems, hrefFor, navItems, titleOf, type Route } from '../app/router';
import { useTheme } from '../app/theme';
import { useToasts } from '../app/toasts';
import { isDatabaseOutdated, onDatabaseOutdated } from '../storage/instance';
import { assetUrl } from './assets';
import { Button, Icon } from './components';

function isActive(item: (typeof navItems)[number], route: Route): boolean {
  if (!item.matches.includes(route.name)) return false;
  return item.kind === undefined || (route.name === 'fleet' && route.kind === item.kind);
}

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

function UpdateBanner() {
  const needRefresh = useNeedRefresh();
  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status">
      <span>Eine neue Version ist verfügbar. Alle Änderungen sind bereits lokal gespeichert.</span>
      <Button variant="primary" size="small" onClick={() => void applyUpdate()}>
        Aktualisieren
      </Button>
      <Button variant="ghost" size="small" onClick={dismissUpdate}>
        Später
      </Button>
    </div>
  );
}

function OutdatedBanner() {
  const [outdated, setOutdated] = useState(isDatabaseOutdated);
  useEffect(() => onDatabaseOutdated(() => setOutdated(true)), []);
  if (!outdated) return null;
  return (
    <div className="update-banner" role="alert">
      <span>
        Rangiermeister wurde in einem anderen Fenster aktualisiert. Bitte diese Seite neu laden.
      </span>
      <Button variant="primary" size="small" onClick={() => window.location.reload()}>
        Neu laden
      </Button>
    </div>
  );
}

function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast${toast.tone === 'error' ? ' toast--error' : ''}`}
          role={toast.tone === 'error' ? 'alert' : undefined}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}

export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const showBack = route.name !== 'home';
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
          <div className="sidebar__group">
            {navItems.map((item) => {
              const active = isActive(item, route);
              return (
                <a
                  key={item.label}
                  href={hrefFor(item.route)}
                  className={`sidebar__link${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </a>
              );
            })}
          </div>
        </nav>
        <p className="sidebar__footer">Version {__APP_VERSION__}</p>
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
            {route.name === 'home' ? 'Rangiermeister' : titleOf(route)}
          </span>
          <div className="topbar__actions">
            <ThemeSwitch />
          </div>
        </header>
        <UpdateBanner />
        <OutdatedBanner />
        <main id="main" className="content" tabIndex={-1}>
          {children}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Hauptbereiche">
        {bottomNavItems.map((item) => {
          const active = isActive(item, route);
          return (
            <a
              key={item.label}
              href={hrefFor(item.route)}
              className={`bottom-nav__item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon name={item.icon} size={22} />
              <span>{item.short}</span>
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
