/** Intervall der Update-Prüfung bei dauerhaft geöffneter App. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Registriert den Service Worker (nur im Build; im Dev-Server gibt es keinen).
 *
 * Neue Versionen werden automatisch übernommen: Der Service Worker aktiviert sich sofort
 * (skipWaiting/clientsClaim, siehe vite.config.ts), und die Seite lädt sich einmalig neu,
 * sobald er die Kontrolle übernimmt. `sw.js` selbst wird nie aus dem HTTP-Cache geladen.
 */
export function startPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;

  const hadController = navigator.serviceWorker.controller !== null;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Erstinstallation (keine alte Version im Tab) braucht keinen Reload.
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });

  const swUrl = `${import.meta.env.BASE_URL}sw.js`;
  navigator.serviceWorker
    .register(swUrl, { scope: import.meta.env.BASE_URL, updateViaCache: 'none' })
    .then((registration) => {
      setInterval(
        () => void registration.update().catch(() => undefined),
        UPDATE_CHECK_INTERVAL_MS,
      );
    })
    .catch((error: unknown) =>
      console.warn('Rangiermeister: Service Worker fehlgeschlagen', error),
    );
}
