import { useState } from 'react';
import { useDemo } from '../app/DemoContext';
import { navigate } from '../app/navigation';
import { PageHeader } from '../components/AppShell';
import { LocomotiveWithTrait, TrackStrip } from '../components/game';
import {
  Badge,
  Button,
  DemoTag,
  Dialog,
  DifficultyPlate,
  EmptyState,
  Notice,
  Panel,
  Segmented,
} from '../components/ui';
import { demoLayout, traits } from '../data/repository';

type View = 'before' | 'after';

export function ActiveOrderPage() {
  const {
    session,
    activeOrder,
    offers,
    chooseOrder,
    setOrderLocomotive,
    startOrder,
    revealStep,
    hideSolution,
    confirmOrder,
    abortOrder,
    settings,
    notify,
  } = useDemo();
  const [view, setView] = useState<View>('after');
  const [dialog, setDialog] = useState<'confirm' | 'abort' | 'intermediate' | null>(null);

  if (!session || !activeOrder) {
    const firstOffer = offers[0];
    return (
      <EmptyState
        title="Kein aktiver Auftrag"
        action={
          <div className="button-row">
            <Button
              variant="primary"
              icon="order"
              onClick={() => navigate(session ? 'orders' : 'sessionNew')}
            >
              {session ? 'Auftrag auswählen' : 'Betriebstag starten'}
            </Button>
            {firstOffer && (
              <Button onClick={() => chooseOrder(firstOffer.id)}>Beispielauftrag öffnen</Button>
            )}
          </div>
        }
      >
        <p>Wähle in der Auftragsübersicht eines der Angebote.</p>
      </EmptyState>
    );
  }

  const { order, locomotiveId, revealedSteps, phase } = activeOrder;
  const source = demoLayout.locations.find((l) => l.id === order.sourceLocationId);
  const target = demoLayout.locations.find((l) => l.id === order.targetLocationId);
  const occupancy = view === 'before' ? order.before : order.after;
  const selectedEntry = session.locomotives.find((l) => l.locomotiveId === locomotiveId);
  const selectedTrait = traits.find((t) => t.id === selectedEntry?.traitId);

  return (
    <>
      <PageHeader
        kicker={`Rangierauftrag ${String(order.number).padStart(3, '0')} · ${phase === 'running' ? 'läuft' : 'gewählt'}`}
        title={order.family}
        actions={<DifficultyPlate difficulty={order.difficulty} />}
      />

      <div className="order-sheet">
        <p className="order-sheet__text">{order.text}</p>
        <div className="order-sheet__meta">
          {source && (
            <Badge kind="location" icon="location">
              Quelle: {source.name}
            </Badge>
          )}
          {target && (
            <Badge kind="location" icon="location">
              Ziel: {target.name}
            </Badge>
          )}
          <Badge kind="wagon" icon="wagon">
            {order.wagonIds.length} Wagen betroffen
          </Badge>
          <DemoTag>Simuliert · nicht solvergeprüft</DemoTag>
        </div>
      </div>

      <div className="two-col">
        <div className="stack">
          <Panel
            title="Gleisbelegung"
            actions={
              <Segmented<View>
                label="Ansicht"
                value={view}
                onChange={setView}
                options={[
                  { value: 'before', label: 'Ausgangslage' },
                  { value: 'after', label: 'Sollzustand' },
                ]}
              />
            }
          >
            <div className="track-list">
              {[source, target].map((location) =>
                location ? (
                  <TrackStrip
                    key={location.id}
                    location={location}
                    wagonIds={occupancy[location.id] ?? []}
                    highlight={order.wagonIds}
                    caption={
                      <Badge kind={location.id === source?.id ? 'neutral' : 'order'}>
                        {location.id === source?.id ? 'Quelle' : 'Ziel'}
                      </Badge>
                    }
                  />
                ) : null,
              )}
            </div>
            <p className="small muted">
              Hervorgehoben: betroffene Wagen. Position 1 liegt an der Zufahrt (vorderster Wagen).
              Nicht beteiligte Wagen dürfen vorübergehend bewegt werden.
            </p>
          </Panel>

          <Panel
            title="Musterlösung"
            actions={
              revealedSteps > 0 ? (
                <Button size="small" variant="ghost" onClick={hideSolution}>
                  Verbergen
                </Button>
              ) : undefined
            }
          >
            {revealedSteps === 0 ? (
              <p className="small muted">
                Standardmäßig verborgen. Schrittweise Hilfe beeinflusst nichts – es gibt keine
                Punkte.
              </p>
            ) : (
              <ol className="solution">
                {order.solutionSteps.slice(0, revealedSteps).map((stepText, index) => (
                  <li key={index}>{stepText}</li>
                ))}
              </ol>
            )}
            <div className="button-row">
              <Button
                icon="help"
                onClick={revealStep}
                disabled={revealedSteps >= order.solutionSteps.length}
              >
                {revealedSteps === 0 ? 'Ersten Schritt aufdecken' : 'Nächsten Schritt aufdecken'}
              </Button>
              <span className="small muted">
                {revealedSteps}/{order.solutionSteps.length}
              </span>
            </div>
            <Notice tone="warning">
              Beispielhafte Schrittfolge zur Gestaltung – keine berechnete Musterlösung. Der Solver
              folgt in Phase 3.
            </Notice>
          </Panel>
        </div>

        <div className="stack">
          <Panel title="Lok auswählen">
            <div className="loco-row loco-row--stacked">
              {session.locomotives.map((entry) => {
                const eligible = order.eligibleLocomotiveIds.includes(entry.locomotiveId);
                return (
                  <div key={entry.locomotiveId}>
                    <LocomotiveWithTrait
                      entry={entry}
                      selected={entry.locomotiveId === locomotiveId}
                      onSelect={() => setOrderLocomotive(entry.locomotiveId)}
                      disabled={!eligible || phase === 'running'}
                    />
                    {!eligible && (
                      <p className="small muted loco-ineligible">
                        Für diesen Auftrag laut Eigenschaft nicht zulässig (Beispiel).
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {selectedTrait && (
              <div
                className={`trait-reminder trait-reminder--${selectedTrait.type === 'Positiv' ? 'positive' : 'negative'}`}
              >
                <strong>{selectedTrait.name}</strong>
                <p className="historic">„{selectedTrait.originalText}“</p>
              </div>
            )}
          </Panel>

          <Panel title="Ablauf" framed>
            {phase === 'selected' ? (
              <>
                <p className="small">Lok wählen und den Auftrag auf der realen Anlage beginnen.</p>
                <Button
                  variant="primary"
                  size="large"
                  block
                  icon="play"
                  onClick={startOrder}
                  disabled={!locomotiveId}
                >
                  Auftrag beginnen
                </Button>
              </>
            ) : (
              <>
                <p className="small">
                  Rangiere jetzt physisch. Bestätige erst, wenn der Sollzustand real hergestellt
                  ist.
                </p>
                <Button
                  variant="primary"
                  size="large"
                  block
                  icon="check"
                  onClick={() => setDialog('confirm')}
                >
                  Ergebnis bestätigen
                </Button>
                {settings.captureIntermediateStates && (
                  <Button block icon="pause" onClick={() => setDialog('intermediate')}>
                    Zwischenstand erfassen
                  </Button>
                )}
              </>
            )}
            <Button variant="danger" block icon="close" onClick={() => setDialog('abort')}>
              Auftrag abbrechen
            </Button>
          </Panel>
        </div>
      </div>

      <Dialog
        open={dialog === 'confirm'}
        title="Ergebnis bestätigen"
        onClose={() => setDialog(null)}
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Noch nicht</Button>
            <Button
              variant="primary"
              icon="check"
              onClick={() => {
                confirmOrder();
                setDialog(null);
                notify(`Auftrag ${order.number} bestätigt. Zustand aktualisiert (Demo).`);
                navigate('orders');
              }}
            >
              Sollzustand ist hergestellt
            </Button>
          </>
        }
      >
        <p>Stimmt die reale Anlage mit dem Sollzustand überein?</p>
        <p className="small muted">
          Die App prüft den Zielzustand nicht per Sensor. Ohne erfasste Zwischenschritte ist die
          Bestätigung eine Selbstauskunft. Weicht etwas ab, bitte stattdessen den Istzustand
          korrigieren.
        </p>
      </Dialog>

      <Dialog
        open={dialog === 'abort'}
        title="Auftrag abbrechen?"
        onClose={() => setDialog(null)}
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Weiter rangieren</Button>
            <Button
              variant="danger"
              onClick={() => {
                abortOrder();
                setDialog(null);
                notify('Auftrag abgebrochen. Neue Angebote erzeugt (Demo).');
                navigate('orders');
              }}
            >
              Abbrechen und Istzustand erfassen
            </Button>
          </>
        }
      >
        <p>
          Ein Abbruch setzt die reale Anlage nicht zurück. Im nächsten Schritt wird der tatsächliche
          Zustand erfasst.
        </p>
      </Dialog>

      <Dialog
        open={dialog === 'intermediate'}
        title="Zwischenstand erfassen"
        onClose={() => setDialog(null)}
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setDialog(null);
              notify('Zwischenstand gespeichert (Demo).');
            }}
          >
            Übernehmen
          </Button>
        }
      >
        <p>
          In der fertigen App werden hier Wagen per Antippen oder Ziehen zwischen Gleisen umgesetzt.
        </p>
        {source && (
          <TrackStrip location={source} wagonIds={order.before[source.id] ?? []} compact />
        )}
        <DemoTag>Nur Darstellung</DemoTag>
      </Dialog>
    </>
  );
}
