import { navigate } from '../app/navigation';
import { Button, EmptyState } from '../components/ui';

export function NotFoundPage() {
  return (
    <EmptyState
      title="Dieses Gleis führt ins Leere"
      action={
        <Button variant="primary" onClick={() => navigate('home')}>
          Zur Startseite
        </Button>
      }
    >
      <p>Die aufgerufene Ansicht gibt es nicht.</p>
    </EmptyState>
  );
}
