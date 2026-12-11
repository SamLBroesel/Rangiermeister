import { PageHeader } from '../components/AppShell';
import { Icon } from '../components/ui';
import { routes, type KnownRoute } from '../app/router';

const groups: { title: string; items: KnownRoute[] }[] = [
  { title: 'Betrieb', items: ['sessionNew', 'session', 'orders', 'activeOrder'] },
  {
    title: 'Anlage & Fuhrpark',
    items: ['layouts', 'editor', 'locations', 'locomotives', 'wagons'],
  },
  { title: 'Regeln', items: ['modes', 'traits', 'events'] },
  { title: 'System', items: ['settings'] },
];

export function MorePage() {
  return (
    <>
      <PageHeader title="Alle Bereiche" />
      {groups.map((group) => (
        <section key={group.title} className="link-list">
          <h2 className="link-list__title">{group.title}</h2>
          {group.items.map((item) => (
            <a key={item} className="link-list__item" href={`#${routes[item].path}`}>
              <Icon name={routes[item].icon} size={20} />
              <span>{routes[item].title}</span>
              <span aria-hidden="true" className="link-list__chevron">
                ›
              </span>
            </a>
          ))}
        </section>
      ))}
    </>
  );
}
