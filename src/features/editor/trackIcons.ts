// Miniaturgrafiken der Gleisbibliotheken (data/track-systems/<id>/icons/*.svg) als URLs.
// Sie werden nur als <img> eingebunden, nie inline gerendert.
const icons = import.meta.glob('../../../data/track-systems/*/icons/*.svg', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function trackIconUrl(trackSystemId: string, iconPath: string): string | undefined {
  return icons[`../../../data/track-systems/${trackSystemId}/${iconPath}`];
}
