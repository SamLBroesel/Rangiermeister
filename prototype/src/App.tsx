import { useEffect, type ReactElement } from 'react';
import { useRoute } from './app/navigation';
import { routes, type RouteName } from './app/router';
import { AppShell } from './components/AppShell';
import { ActiveOrderPage } from './pages/ActiveOrderPage';
import { EditorPage } from './pages/EditorPage';
import { LocomotivesPage, WagonsPage } from './pages/FleetPages';
import { LayoutsPage } from './pages/LayoutsPage';
import { LocationsPage } from './pages/LocationsPage';
import { MorePage } from './pages/MorePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OrdersPage } from './pages/OrdersPage';
import { EventsPage, ModesPage, TraitsPage } from './pages/RulesPages';
import { SessionNewPage } from './pages/SessionNewPage';
import { SessionPage } from './pages/SessionPage';
import { SettingsPage } from './pages/SettingsPage';
import { StartPage } from './pages/StartPage';

const pages: Record<RouteName, () => ReactElement> = {
  home: StartPage,
  sessionNew: SessionNewPage,
  session: SessionPage,
  orders: OrdersPage,
  activeOrder: ActiveOrderPage,
  layouts: LayoutsPage,
  editor: EditorPage,
  locomotives: LocomotivesPage,
  wagons: WagonsPage,
  locations: LocationsPage,
  traits: TraitsPage,
  events: EventsPage,
  modes: ModesPage,
  settings: SettingsPage,
  more: MorePage,
  notFound: NotFoundPage,
};

export function App() {
  const route = useRoute();
  const Page = pages[route];
  useEffect(() => {
    document.title =
      route === 'home' || route === 'notFound'
        ? 'Rangiermeister'
        : `${routes[route].title} – Rangiermeister`;
  }, [route]);
  return (
    <AppShell route={route}>
      <Page key={route} />
    </AppShell>
  );
}
