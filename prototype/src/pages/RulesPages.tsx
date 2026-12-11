import { useState } from 'react';
import { useDemo } from '../app/DemoContext';
import { navigate } from '../app/navigation';
import { PageHeader } from '../components/AppShell';
import { Badge, Button, DemoTag, Icon, Notice, Panel, Segmented, Toggle } from '../components/ui';
import { assetUrl } from '../assets';
import { modes } from '../data/modes';
import { eventDefinitions, traits } from '../data/repository';
import type { TraitType } from '../model/types';

export function TraitsPage() {
  const [filter, setFilter] = useState<'Alle' | TraitType>('Alle');
  const [openId, setOpenId] = useState<string | null>(null);
  const list = traits.filter((t) => filter === 'Alle' || t.type === filter);
  return (
    <>
      <PageHeader
        kicker="Regeln"
        title="Lokeigenschaften"
        description="Jede Lok erhält zu Beginn eines Betriebstags eine zufällige Eigenschaft. Originaltexte aus der Kartenspiel-Vorlage."
        actions={<img src={assetUrl('icons/eigenschaft.webp')} alt="" className="page-emblem" />}
      />
      <div className="filter-bar">
        <Segmented<'Alle' | TraitType>
          label="Art der Eigenschaft"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'Alle', label: `Alle ${traits.length}` },
            {
              value: 'Positiv',
              label: `Positiv ${traits.filter((t) => t.type === 'Positiv').length}`,
            },
            {
              value: 'Negativ',
              label: `Negativ ${traits.filter((t) => t.type === 'Negativ').length}`,
            },
          ]}
        />
      </div>
      <div className="trait-grid">
        {list.map((trait) => {
          const open = openId === trait.id;
          return (
            <article
              key={trait.id}
              className={`trait-card trait-card--${trait.type === 'Positiv' ? 'positive' : 'negative'}`}
            >
              <header className="trait-card__header">
                <Icon name={trait.type === 'Positiv' ? 'positive' : 'negative'} size={22} />
                <h2>{trait.name}</h2>
                <Badge kind={trait.type === 'Positiv' ? 'positive' : 'negative'}>
                  {trait.type}
                </Badge>
              </header>
              <p className="historic trait-card__text">„{trait.originalText}“</p>
              <button
                type="button"
                className="link-btn"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : trait.id)}
              >
                {open ? 'Digitale Umsetzung ausblenden' : 'Digitale Umsetzung anzeigen'}
              </button>
              {open && (
                <div className="trait-card__draft">
                  <p className="small">{trait.digitalDraft ?? 'Noch kein Vorschlag.'}</p>
                  <DemoTag>
                    Entwurf · Status:{' '}
                    {trait.implementationStatus === 'planned'
                      ? 'geplant (Phase 4)'
                      : trait.implementationStatus}
                  </DemoTag>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}

export function EventsPage() {
  const { session, notify } = useDemo();
  const [enabled, setEnabled] = useState(session?.settings.eventsEnabled ?? false);
  const [active, setActive] = useState<string[]>(eventDefinitions.map((e) => e.id));
  const [trigger, setTrigger] = useState<'start' | 'afterOrders' | 'manual'>('afterOrders');
  return (
    <>
      <PageHeader
        kicker="Regeln"
        title="Ereignisse & Betriebsbedingungen"
        description="Optionales Modul, standardmäßig aus. Nie während eines unbestätigten Auftrags; nicht anwendbare Ereignisse werden ohne Nachteil übersprungen."
        actions={<img src={assetUrl('icons/ereignis.webp')} alt="" className="page-emblem" />}
      />
      <Panel title="Modul">
        <Toggle
          label="Ereignisse verwenden"
          checked={enabled}
          onChange={setEnabled}
          description="Gilt als Voreinstellung für neue Betriebstage."
        />
        <div className="field">
          <span className="field__label">Auslösung</span>
          <Segmented
            label="Auslösung"
            value={trigger}
            onChange={setTrigger}
            options={[
              { value: 'start', label: 'Zu Beginn' },
              { value: 'afterOrders', label: 'Nach N Aufträgen' },
              { value: 'manual', label: 'Manuell' },
            ]}
          />
          <span className="field__hint">
            Häufigkeit noch nicht festgelegt <DemoTag>Entwurf</DemoTag>
          </span>
        </div>
      </Panel>
      <div className="event-grid">
        {eventDefinitions.map((event) => {
          const on = active.includes(event.id);
          return (
            <article key={event.id} className={`event-tile${on && enabled ? '' : ' is-off'}`}>
              <header>
                <h2>{event.name}</h2>
                {event.changesState ? (
                  <Badge kind="order" icon="switch">
                    Ändert Zustand
                  </Badge>
                ) : (
                  <Badge kind="position" icon="light">
                    Atmosphäre
                  </Badge>
                )}
              </header>
              <p className="small">{event.effect}</p>
              <Toggle
                label="Aktiv"
                checked={on}
                disabled={!enabled}
                onChange={(value) =>
                  setActive(value ? [...active, event.id] : active.filter((id) => id !== event.id))
                }
              />
            </article>
          );
        })}
      </div>
      <Notice>
        Zustandsändernde Ereignisse machen bestehende Lösungen ungültig. Keine automatische
        Hardwaresteuerung: Licht, Sound und Rauch werden nur bei ausgerüsteten Fahrzeugen
        vorgeschlagen.
      </Notice>
      <Button onClick={() => notify('Voreinstellung übernommen (nur Demo).')}>
        Als Voreinstellung übernehmen
      </Button>
    </>
  );
}

export function ModesPage() {
  return (
    <>
      <PageHeader
        kicker="Regeln"
        title="Spielmodi"
        description="Alle Modi funktionieren ohne Online-Zwang. Keine Punkte oder Ranglisten im Grundspiel."
        actions={<img src={assetUrl('icons/plakette.webp')} alt="" className="page-emblem" />}
      />
      <div className="mode-grid">
        {modes.map((mode) => (
          <article key={mode.id} className="mode-card">
            <header>
              <span className="mode-card__icon">
                <Icon name={mode.icon} size={26} />
              </span>
              <h2>{mode.name}</h2>
            </header>
            <p>{mode.description}</p>
            <div className="badge-row">
              {mode.multiPlayer && (
                <Badge kind="locomotive" icon="users">
                  Mehrere Spieler
                </Badge>
              )}
              <Badge kind="neutral">Umsetzung Phase {mode.phase}</Badge>
              {mode.description.includes('Entwurf') && <DemoTag>Entwurf</DemoTag>}
            </div>
          </article>
        ))}
      </div>
      <Button variant="primary" icon="play" onClick={() => navigate('sessionNew')}>
        Betriebstag mit Modus starten
      </Button>
    </>
  );
}
