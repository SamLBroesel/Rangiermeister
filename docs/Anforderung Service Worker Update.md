# Anforderung: Automatische Aktualisierung über den Service Worker

## Hintergrund

Nach einem Deploy sehen Anwender weiterhin alte Dateien, z. B. ausgetauschte Grafiken. Grund ist der Service Worker: Er liefert Dateien aus seinem eigenen Cache, und ein neuer Service Worker wird erst aktiv, wenn alle Tabs der App geschlossen sind. Nur ein harter Reload (Strg+F5) umgeht das.

## Ziel

Nach einem Deploy sollen Anwender die neue Version automatisch erhalten, ohne selbst etwas tun zu müssen: kein Strg+F5, kein Cache-Leeren, kein Schließen aller Tabs.

## Umsetzung

### 1. Cache versionieren und alte Caches löschen

- Der Cache-Name im Service Worker enthält eine Version, z. B. `app-<commit-hash>`.
- Die Version wird **bei jedem Build/Deploy automatisch** gesetzt, z. B. über Commit-Hash oder Build-Zeitstempel im Build- bzw. GitHub-Workflow. Kein manuelles Hochzählen.
- Im `activate`-Event löscht der neue Service Worker alle Caches, deren Name nicht der aktuellen Version entspricht.

### 2. Neuen Service Worker sofort aktivieren

- Im `install`-Event `self.skipWaiting()` aufrufen.
- Im `activate`-Event, nach dem Aufräumen der Caches, `self.clients.claim()` aufrufen.
- Der neue Service Worker übernimmt damit sofort alle offenen Tabs.

### 3. Seite automatisch neu laden, wenn ein neuer Service Worker übernimmt

- Die Registrierung erfolgt mit `{ updateViaCache: 'none' }`, damit `sw.js` selbst nie aus dem HTTP-Cache geladen wird.
- Die App prüft regelmäßig auf Updates, z. B. stündlich mit `registration.update()`.
- Bei `navigator.serviceWorker`-Event `controllerchange` wird die Seite **einmalig** neu geladen. Ein Schutz-Flag verhindert Reload-Schleifen.

## Beispielcode (Orientierung)

**Service Worker:**

```js
const CACHE = 'app-__BUILD_VERSION__'; // wird beim Build automatisch ersetzt

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
```

**Registrierung in der App:**

```js
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    .then(reg => setInterval(() => reg.update(), 60 * 60 * 1000));

  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
}
```

## Akzeptanzkriterien

- [ ] Nach einem Deploy mit geänderter Grafik zeigt ein **normales F5** die neue Grafik.
- [ ] Eine bereits geöffnete App lädt sich nach dem Update-Check einmal automatisch neu und zeigt danach die neue Version.
- [ ] In den DevTools (Application → Cache Storage) gibt es nach dem Update nur noch den Cache der aktuellen Version.
- [ ] In den DevTools (Application → Service Workers) bleibt kein neuer Service Worker im Status „waiting“ hängen.
- [ ] Die Cache-Version ändert sich bei jedem Deploy automatisch, ohne manuellen Eingriff.
- [ ] Es entsteht keine Reload-Schleife.
- [ ] Die App funktioniert weiterhin offline mit der zuletzt geladenen Version (falls bisher offline-fähig).

## Hinweis

Der automatische Reload kann mitten in der Nutzung passieren. Falls in der App ungespeicherte Eingaben möglich sind, prüfen, ob stattdessen ein Hinweis „Neue Version verfügbar – neu laden“ angezeigt werden soll.

## Nicht Teil dieser Anforderung

- Umstellung der Cache-Strategie auf „Network first“ für HTML und Grafiken
