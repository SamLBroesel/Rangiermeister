// Auftragsangebote aus dem bestätigten Zustand (Phase 3): nur Aufträge mit nachgewiesener,
// unabhängig nachgespielter Lösung. Auswahl und Lokeigenschaften folgen in Phase 4.
import { useEffect, useState } from 'react';
import { navigate } from '../../app/navigation';
import { newSeed } from '../../domain/random';
import type { Session } from '../../domain/session/session';
import { difficultyLabels, type Difficulty } from '../../domain/shunting/order';
import type { OrderResult } from '../../generator/orders';
import { sessionRepository, useLiveQuery } from '../../storage/instance';
import { PageHeader } from '../../ui/AppShell';
import { Button, EmptyState, Notice, Panel, Segmented, Stepper } from '../../ui/components';
import { OrderCard } from './OrderCard';
import { useOrderGeneration } from './useOrderGeneration';

type Filter = 'all' | Difficulty;

interface OfferSettings {
  filter: Filter;
  count: number;
  seed: number;
}

/** Letzte Angebote je Betriebstag und Revision: Zurücknavigieren rechnet nicht neu. */
const cache = new Map<string, { settings: OfferSettings; result: OrderResult }>();

export function OrdersPage() {
  const current = useLiveQuery(() => sessionRepository.currentSession(), 'current-session');
  if (current.status === 'loading') return <p className="muted">Lädt …</p>;
  if (current.status === 'error') {
    return <p role="alert">Der Betriebstag konnte nicht geladen werden.</p>;
  }
  const session = current.value;
  if (session?.status !== 'active') {
    return (
      <>
        <PageHeader kicker="Spielbetrieb" title="Aufträge" />
        <EmptyState
          title="Kein bestätigter Betriebstag"
          action={
            <Button variant="primary" onClick={() => navigate({ name: 'session' })}>
              Zum Betriebstag
            </Button>
          }
        >
          Aufträge entstehen aus dem bestätigten Anlagenzustand eines laufenden Betriebstags.
        </EmptyState>
      </>
    );
  }
  return <Offers key={`${session.id}-${session.stateRevision}`} session={session} />;
}

function Offers({ session }: { session: Session }) {
  const cacheKey = `${session.id}-${session.stateRevision}`;
  const cached = cache.get(cacheKey);
  const [settings, setSettings] = useState<OfferSettings>(
    cached?.settings ?? { filter: 'all', count: 3, seed: newSeed() },
  );
  const { state, start, cancel } = useOrderGeneration();
  const requestKey = `${cacheKey}-${settings.filter}-${settings.count}-${settings.seed}`;
  const cachedResult =
    cached && JSON.stringify(cached.settings) === JSON.stringify(settings) ? cached.result : null;
  const result =
    state.status === 'done' && state.requestKey === requestKey ? state.result : cachedResult;

  useEffect(() => {
    if (cachedResult) return;
    start(
      {
        content: session.layout,
        trackSystemId: session.trackSystemId,
        vehicles: session.vehicles,
        locomotives: session.setup.locomotives,
        placements: session.placements,
        stateRevision: session.stateRevision,
        seed: settings.seed,
        count: settings.count,
        difficulties: settings.filter === 'all' ? [] : [settings.filter],
      },
      requestKey,
    );
    // Neu starten nur bei geänderten Einstellungen; cachedResult hängt davon ab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  useEffect(() => {
    if (state.status === 'done' && state.requestKey === requestKey) {
      cache.set(cacheKey, { settings, result: state.result });
    }
  }, [state, requestKey, cacheKey, settings]);

  const offers = result?.status === 'ok' ? result.offers : [];
  const running = state.status === 'running';

  return (
    <>
      <PageHeader
        kicker={`Betriebstag · Zustand Revision ${session.stateRevision}`}
        title="Auftragsangebote"
        description="Jedes Angebot hat eine im digitalen Modell gefundene und unabhängig nachgespielte Lösung. Ungeprüfte Aufgaben werden nie angeboten."
      />
      <div className="filter-bar">
        <Segmented<Filter>
          label="Schwierigkeit"
          value={settings.filter}
          onChange={(filter) => setSettings((old) => ({ ...old, filter }))}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'easy', label: difficultyLabels.easy },
            { value: 'medium', label: difficultyLabels.medium },
            { value: 'hard', label: difficultyLabels.hard },
          ]}
        />
        <div className="inline-field">
          <span>Angebote</span>
          <Stepper
            label="Anzahl Angebote"
            value={settings.count}
            min={1}
            max={5}
            onChange={(count) => setSettings((old) => ({ ...old, count }))}
          />
        </div>
        <Button
          icon="undo"
          disabled={running}
          onClick={() => setSettings((old) => ({ ...old, seed: newSeed() }))}
        >
          Neue Angebote
        </Button>
      </div>

      {running && (
        <Notice title="Aufträge werden geprüft …">
          <span aria-live="polite">
            {state.progress
              ? `${state.progress.examined} Kandidaten untersucht, ${state.progress.found} mit Lösungsnachweis.`
              : 'Der Solver sucht Lösungen im Rangiermodell.'}
          </span>{' '}
          <Button variant="ghost" onClick={cancel}>
            Abbrechen
          </Button>
        </Notice>
      )}
      {state.status === 'failed' && (
        <Notice tone="warning" title="Generator abgebrochen">
          {state.message}
        </Notice>
      )}
      {result?.status === 'invalid' && (
        <Notice tone="warning" title="Keine Aufträge möglich">
          {result.message}
        </Notice>
      )}

      {result?.status === 'ok' && !running && (
        <>
          {offers.length > 0 && offers.length < settings.count && (
            <Notice tone="warning">
              Es wurden nur {offers.length} von {settings.count} gewünschten Angeboten mit
              Lösungsnachweis gefunden. Es werden transparent weniger angezeigt, statt ungeprüfte
              Aufgaben aufzufüllen.
            </Notice>
          )}
          {offers.length === 0 ? (
            <EmptyState
              title="Keine passenden Aufträge"
              action={
                settings.filter !== 'all' ? (
                  <Button onClick={() => setSettings((old) => ({ ...old, filter: 'all' }))}>
                    Filter zurücksetzen
                  </Button>
                ) : undefined
              }
            >
              Für diesen Zustand wurde kein Auftrag mit Lösungsnachweis gefunden. Filter ändern,
              Zustand korrigieren oder ohne Pflichtaufträge weiterspielen.
            </EmptyState>
          ) : (
            <div className="order-grid">
              {offers.map((offer, index) => (
                <OrderCard
                  key={offer.id}
                  offer={offer}
                  number={index + 1}
                  content={session.layout}
                  vehicles={session.vehicles}
                />
              ))}
            </div>
          )}
          <p className="small muted">
            {result.stats.examined} Kandidaten untersucht: {result.stats.solved} lösbar,{' '}
            {result.stats.unsolvable} im Modell unlösbar, {result.stats.unknown} ohne Ergebnis im
            Zeitbudget (nicht angeboten)
            {result.stats.filtered > 0 &&
              `, ${result.stats.filtered} durch den Filter ausgeblendet`}
            {result.timedOut && '; Gesamtzeit erreicht'}.
          </p>
        </>
      )}

      <Notice>
        Die Auswahl eines Auftrags, Lokeigenschaften als Regeln und die Musterlösung folgen in der
        nächsten Ausbaustufe. Die Eignung der Loks berücksichtigt bisher nur Länge und Standort.
      </Notice>

      <Panel title="Was das Rangiermodell annimmt">
        <ul className="model-limits">
          <li>
            Fahrzeuge stehen nur auf Gleisen ohne Weichen. Ein Verband muss nach jeder Fahrt
            vollständig in ein Gleis passen (Länge über Puffer, abzüglich Freihaltebereich).
          </li>
          <li>
            Kuppeln und Entkuppeln ist überall möglich, alle Kupplungen gelten als kompatibel.
          </li>
          <li>
            Eine Lok schiebt alles vor sich mit und zieht beliebig viele Wagen. Andere Loks werden
            nicht geschleppt.
          </li>
          <li>
            Am Ende eines Auftrags stehen alle Fahrzeuge in Standorten. Nicht genannte Wagen dürfen
            bewegt werden und beliebig in Standorten stehen.
          </li>
          <li>
            „Fahrten“ zählen Bewegungen einer Lok von Gleis zu Gleis. Die Schwierigkeit (bis 4
            leicht, 5–10 mittel, darüber schwer) ist ein Entwurf.
          </li>
          <li>
            Ein Nachweis gilt für das digitale Modell. Er schützt nicht vor Messfehlern, Entgleisung
            oder Kupplungsproblemen auf der realen Anlage.
          </li>
        </ul>
      </Panel>
    </>
  );
}
