import { useEffect } from 'react';
import { useRoute } from './app/navigation';
import { titleOf, type Route } from './app/router';
import { EditorRoute, ExampleRoute } from './features/editor/EditorPage';
import { FleetPage } from './features/fleet/FleetPage';
import { HomePage } from './features/home/HomePage';
import { HistoryPage } from './features/history/HistoryPage';
import { ScenariosPage } from './features/scenarios/ScenariosPage';
import { ActiveOrderPage } from './features/orders/ActiveOrderPage';
import { OrdersPage } from './features/orders/OrdersPage';
import { LayoutsPage } from './features/layouts/LayoutsPage';
import { SessionNewPage } from './features/session/SessionNewPage';
import { SessionPage } from './features/session/SessionPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { AppShell } from './ui/AppShell';
import { HintLayer } from './ui/HintLayer';
import { Button, EmptyState } from './ui/components';
import { navigate } from './app/navigation';

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'layouts':
      return <LayoutsPage />;
    case 'editor':
      return <EditorRoute layoutId={route.layoutId} />;
    case 'example':
      return <ExampleRoute exampleId={route.exampleId} />;
    case 'fleet':
      return <FleetPage key={route.kind} kind={route.kind} />;
    case 'session':
      return <SessionPage />;
    case 'sessionNew':
      return <SessionNewPage />;
    case 'orders':
      return <OrdersPage />;
    case 'activeOrder':
      return <ActiveOrderPage />;
    case 'history':
      return <HistoryPage />;
    case 'scenarios':
      return <ScenariosPage />;
    case 'settings':
      return <SettingsPage />;
    case 'notFound':
      return (
        <EmptyState
          title="Seite nicht gefunden"
          action={<Button onClick={() => navigate({ name: 'home' })}>Zur Startseite</Button>}
        >
          Diese Adresse gibt es in Rangiermeister nicht.
        </EmptyState>
      );
  }
}

export function App() {
  const route = useRoute();
  useEffect(() => {
    document.title =
      route.name === 'home' ? 'Rangiermeister' : `${titleOf(route)} – Rangiermeister`;
  }, [route]);
  return (
    <AppShell route={route}>
      <Page route={route} />
      <HintLayer />
    </AppShell>
  );
}
