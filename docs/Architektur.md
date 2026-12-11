# Architektur
Verbindlich: React + TypeScript + Vite, vite-plugin-pwa/Workbox, Dexie.js/IndexedDB, CSS-Variablen, GitHub Pages/GitHub Actions. Kein Backend, keine Modellbahnsteuerung. Deutsch; interne IDs sprachneutral. Versionswahl anhand Schwesterprojekt prüfen, keine erfundenen Versionspins.

## Module
`domain/` reine Typen, Regeln, Zustandsübergänge; `solver/` Suche und unabhängiger Replay; `generator/` Kandidaten und Text; `storage/` Dexie, Migrationen, Import/Export; `sync/` Provider und Dropbox; `features/` Anlageneditor, Fuhrpark, Spiel, Historie; `ui/` Komponenten, Themes, Icons; `workers/` Solver; `tests/` Unit, Integration, E2E.

## PWA
Vite base für Repository-Unterpfad, Hash-Routing oder geprüfter SPA-Fallback. Manifest start_url/scope relativ, Icons 192/512 und maskable. App-Shell und mitgelieferte Bibliothek offline cachen; Nutzerdaten in IndexedDB, nicht Cache Storage. Updates erst nach Zustimmung und gesichertem Zustand. GitHub Actions: install, lint, typecheck, test, build, Pages deploy. Keine Secrets im Frontend. Offline nach Erstinstallation; Browser kann Speicher löschen, Export anbieten.

## Dropbox
Optionaler Provider; lokale Daten sind jederzeit nutzbar. OAuth 2 Authorization Code mit PKCE für öffentliche Browser-App, registrierte Redirect-URI inkl. Pages-Unterpfad, kein Client-Secret. App-folder und minimale Scopes für Lesen/Schreiben. Tokens nicht in Export, Logs oder Service-Worker-Cache; Reauth bei Ablauf, Refresh-Strategie nach Schwesterprojekt und Dropbox-Konfiguration prüfen. Keine automatische Anmeldung voraussetzen.

Sync-Protokoll: versioniertes Manifest mit Entitätsrevisionen, Hashes, Tombstones; Inhalte und Bilder nach Hash. Remote-Datei-Revision für bedingte Updates nutzen, bei Konflikt neu lesen und vergleichen. Upload Blobs vor Manifest, Manifest als Commit; Download validieren und transaktional übernehmen. Drei-Wege-Vergleich gegen letzten gemeinsamen Stand. Unabhängige Änderungen zusammenführen, konkurrierende Änderungen an aktiver Partie als Konfliktkopie erhalten; niemals zwei Rangierzustände blind mergen. Löschung vs Änderung explizit auflösen. Offline-Queue, Wiederholung mit Backoff, sichtbarer Sync-Status, manueller Sync. Logout löscht Tokens, nicht lokale Daten. Dropbox ist Sync, nicht Ersatz für Export/Backup.

## Sicherheit
Importgrößen begrenzen, MIME und Schema prüfen, SVG aus Nutzereingaben nicht ungeprüft inline rendern, keine HTML-Injektion, CSP soweit Hosting erlaubt. Keine personenbezogenen Daten außer optionalen Spielernamen erforderlich.
