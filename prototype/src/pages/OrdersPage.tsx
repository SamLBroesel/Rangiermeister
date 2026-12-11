import { useDemo } from '../app/DemoContext';
import { navigate } from '../app/navigation';
import { PageHeader } from '../components/AppShell';
import { OrderCard } from '../components/game';
import { Button, DemoTag, EmptyState, Notice, Segmented, Stepper } from '../components/ui';
import { demoLayout } from '../data/repository';
import type { Difficulty } from '../model/types';

export function OrdersPage() {
  const {
    session,
    offers,
    activeOrder,
    settings,
    updateSettings,
    regenerateOffers,
    chooseOrder,
    notify,
  } = useDemo();

  if (!session) {
    return (
      <EmptyState
        title="Kein laufender Betriebstag"
        action={
          <Button variant="primary" onClick={() => navigate('sessionNew')}>
            Betriebstag starten
          </Button>
        }
      >
        <p>Aufträge entstehen aus dem bestätigten Zustand eines Betriebstags.</p>
      </EmptyState>
    );
  }

  if (activeOrder) {
    return (
      <>
        <PageHeader kicker="Auftragsübersicht" title="Auftrag gewählt" />
        <Notice title={`Auftrag ${String(activeOrder.order.number).padStart(3, '0')} ist aktiv`}>
          Die übrigen Angebote wurden bei der Auswahl verworfen. Nach Bestätigung oder Abbruch
          werden neue Angebote aus dem dann gültigen Zustand erzeugt.
        </Notice>
        <OrderCard
          order={activeOrder.order}
          locations={demoLayout.locations}
          footer={
            <Button variant="primary" block icon="switch" onClick={() => navigate('activeOrder')}>
              Zum aktiven Auftrag
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        kicker="Auftragsübersicht"
        title="Wähle deinen nächsten Auftrag"
        description="Jedes Angebot benötigt später eine unabhängig geprüfte Musterlösung. In Phase 0 sind die Angebote simuliert."
        actions={<DemoTag>Nicht solvergeprüft</DemoTag>}
      />
      <div className="filter-bar">
        <Segmented<Difficulty | 'Alle'>
          label="Schwierigkeit"
          value={settings.difficultyFilter}
          onChange={(difficultyFilter) => updateSettings({ difficultyFilter })}
          options={[
            { value: 'Alle', label: 'Alle' },
            { value: 'Leicht', label: 'Leicht' },
            { value: 'Mittel', label: 'Mittel' },
            { value: 'Schwer', label: 'Schwer' },
          ]}
        />
        <div className="inline-field">
          <span>Angebote</span>
          <Stepper
            label="Anzahl Angebote"
            value={settings.offerCount}
            min={1}
            max={5}
            onChange={(offerCount) => updateSettings({ offerCount })}
          />
        </div>
        <Button icon="undo" onClick={regenerateOffers}>
          Neue Angebote
        </Button>
      </div>
      {offers.length < settings.offerCount && (
        <Notice tone="warning">
          Es wurden nur {offers.length} gültige Angebote gefunden. Es werden transparent weniger
          angezeigt, statt ungeprüfte Aufgaben aufzufüllen.
        </Notice>
      )}
      {offers.length === 0 ? (
        <EmptyState
          title="Keine passenden Aufträge"
          action={
            <Button onClick={() => updateSettings({ difficultyFilter: 'Alle' })}>
              Filter zurücksetzen
            </Button>
          }
        >
          <p>Filter ändern, Zustand korrigieren oder in den freien Betrieb wechseln.</p>
        </EmptyState>
      ) : (
        <div className="order-grid">
          {offers.map((offer) => (
            <OrderCard
              key={offer.id}
              order={offer}
              locations={demoLayout.locations}
              onChoose={() => {
                chooseOrder(offer.id);
                notify(
                  `Auftrag ${offer.number} übernommen, ${offers.length - 1} Angebote verworfen.`,
                );
                navigate('activeOrder');
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
