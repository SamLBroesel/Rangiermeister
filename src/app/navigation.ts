import { useSyncExternalStore } from 'react';
import { hrefFor, parentOf, parseHash, type Route } from './router';

const listeners = new Set<() => void>();
let inAppDepth = 0;
// Gleiche Adresse → dasselbe Objekt (useSyncExternalStore verlangt stabile Schnappschüsse).
let cached: { hash: string; route: Route } | null = null;

function currentRoute(): Route {
  const hash = window.location.hash;
  if (cached?.hash !== hash) cached = { hash, route: parseHash(hash) };
  return cached.route;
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

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, currentRoute);
}

export function navigate(route: Route): void {
  const href = hrefFor(route);
  if (window.location.hash === href) return;
  inAppDepth += 1;
  window.location.hash = href;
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
