import { useSyncExternalStore } from 'react';
import { hrefFor, parentOf, parseHash, type KnownRoute, type RouteName } from './router';

const listeners = new Set<() => void>();
let inAppDepth = 0;

function currentRoute(): RouteName {
  return parseHash(window.location.hash);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('hashchange', notify);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('hashchange', notify);
  };
}

export function useRoute(): RouteName {
  return useSyncExternalStore(subscribe, currentRoute);
}

export function navigate(route: KnownRoute): void {
  if (currentRoute() === route) return;
  inAppDepth += 1;
  window.location.hash = hrefFor(route);
  window.scrollTo({ top: 0 });
}

/** Zurück im App-Verlauf; ohne Verlauf (Direktaufruf, Reload) zur übergeordneten Ansicht. */
export function navigateBack(): void {
  if (inAppDepth > 0) {
    inAppDepth -= 1;
    window.history.back();
    return;
  }
  const parent = parentOf(currentRoute());
  if (parent) window.location.replace(hrefFor(parent));
}
