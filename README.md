# Rangiermeister

Offline-fähige Web-App (PWA) für lösbare Rangieraufträge auf der eigenen Modellbahn. Einstieg für
die Entwicklung: `CLAUDE.md`, danach `docs/Anforderungen.md`, `docs/Entwicklungsphasen.md` und
`branding/Branding.md`.

## Stand

Phase 2: Projektgerüst, lokale Datenbank (IndexedDB über Dexie), Fuhrpark, grafischer
Gleisplaneditor mit Prüfung und Freigabe sowie der Betriebstag: zufälliger Spielaufbau mit Loks,
Eigenschaften und Stellplätzen, Längenprüfung, verbindliche Bestätigung und Wiederaufnahme. Die
Beispielanlage „Timesaver“ wird aus den Originaldaten erzeugt und ist schreibgeschützt. Solver und
Aufträge folgen in Phase 3. Entscheidungen: `docs/Phase1-Grundlagen.md`,
`docs/Phase2-Aufstellung.md`, Import: `docs/Gleisplan-Import.md`, Dropbox: `docs/Dropbox.md`.

Der freigegebene Phase-0-Design-Dummy liegt unverändert in `prototype/` und wird nicht mehr
veröffentlicht.

## Entwicklung

Voraussetzung: Node.js ≥ 24.

```bash
npm install
npm run dev          # http://localhost:5173
npm run typecheck
npm run lint
npm test             # Vitest (Domäne, Import, Speicher, Dropbox)
npm run build        # Produktionsbuild mit Service Worker nach dist/
npm run preview      # Build lokal ansehen
```

Für Dropbox lokal `VITE_DROPBOX_APP_KEY` in `.env.local` eintragen. Die Datei wird nie
eingecheckt. Ohne Key läuft die App ohne Dropbox.

## Struktur

| Ordner                | Inhalt                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------- |
| `src/domain/`         | Fachlogik ohne UI: Geometrie, Gleiskatalog, Anlage, Platzierung, Topologie, Prüfung, Fuhrpark |
| `src/library/`        | Mitgelieferte Daten: Gleissysteme, Beispielanlagen, Fahrzeugbibliothek                        |
| `src/storage/`        | Dexie-Datenbank, Repository mit Revisionsprüfung, Bilder                                      |
| `src/sync/dropbox/`   | Dropbox-Anmeldung (PKCE) und API                                                              |
| `src/features/`       | Seiten: Start, Anlagen, Editor, Fuhrpark, Einstellungen                                       |
| `src/ui/`, `src/app/` | Komponenten, Styles, Navigation, Theme, PWA                                                   |
| `data/`               | Gleisbibliotheken und Beispielanlagen (Originaldaten, nur lesen)                              |
| `branding/`           | Logos, Farben, Grafiken (Quelle für `public/assets/`)                                         |

## Veröffentlichung

Jeder Push auf `main` prüft und baut die App und veröffentlicht sie auf GitHub Pages
(`.github/workflows/deploy-pages.yml`).
