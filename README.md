# Rangiermeister

Offline-fähige Web-App (PWA) für lösbare Rangieraufträge auf der eigenen Modellbahn. Einstieg für
die Entwicklung: `CLAUDE.md`, danach `docs/Anforderungen.md`, `docs/Entwicklungsphasen.md` und
`branding/Branding.md`.

## Stand

Phase 7 (alle Phasen umgesetzt): Projektgerüst, lokale Datenbank (IndexedDB über Dexie), Fuhrpark, grafischer
Gleisplaneditor mit Prüfung und Freigabe sowie der Betriebstag: zufälliger Spielaufbau mit Loks,
Eigenschaften und Stellplätzen, Längenprüfung, verbindliche Bestätigung und Wiederaufnahme sowie Auftragsangebote: Rangiermodell, Solver mit unabhängiger Replay-Prüfung, Generator mit Schwierigkeitsfilter (nur nachgewiesen lösbare Aufträge), Lokeigenschaften als ausführbare Regeln (Entwurf), Auftragsauswahl mit Lokwahl, Varianten und optionaler Musterlösung sowie der vollständige Spielablauf: Abschluss mit Zielprüfung, Zwischenstand, Abbruch, Korrektur, Spielende, Solo und freier Betrieb, Historie sowie abwechselnd und kooperativ, Szenarien/Kampagnen und optionale Betriebsbedingungen, Datensicherung (Export/Import mit Vorschau) und Dropbox-Abgleich mit Konfliktbehandlung; offline nach dem ersten Laden. Die
Beispielanlage „Timesaver“ wird aus den Originaldaten erzeugt und ist schreibgeschützt. Entscheidungen: `docs/Phase1-Grundlagen.md`,
`docs/Phase2-Aufstellung.md`, `docs/Phase3-Rangiermodell.md`, `docs/Phase4-Lokeigenschaften.md`, `docs/Phase5-Spielablauf.md`, `docs/Phase6-Modi-Szenarien-Ereignisse.md`, `docs/Phase7-Abgleich-Sicherung.md`, Aufstellung: `docs/Aufstellung.md`, Import: `docs/Gleisplan-Import.md`, DKW 24624: `docs/DKW-24624.md`, Fahrzeugbibliothek: `docs/Fahrzeugbibliothek.md`, Dropbox: `docs/Dropbox.md`.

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
npm run vehicles     # Fahrzeugbibliothek aus data/vehicles/Vehicles.xlsx übernehmen
```

Für Dropbox lokal `VITE_DROPBOX_APP_KEY` in `.env.local` eintragen. Die Datei wird nie
eingecheckt. Ohne Key läuft die App ohne Dropbox.

## Struktur

| Ordner                | Inhalt                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/`         | Fachlogik ohne UI: Geometrie, Gleiskatalog, Anlage, Topologie, Prüfung, Standortlängen, Fuhrpark, Betriebstag, Rangiermodell |
| `src/generator/`      | Spielaufbau und Auftragsgenerator (deterministisch je Seed)                                                                  |
| `src/solver/`         | Suche und unabhängige Replay-Prüfung                                                                                         |
| `src/workers/`        | Web Worker für den Auftragsgenerator                                                                                         |
| `src/library/`        | Mitgelieferte Daten: Gleissysteme, Beispielanlagen, Fahrzeugbibliothek                                                       |
| `src/storage/`        | Dexie-Datenbank, Repository mit Revisionsprüfung, Bilder                                                                     |
| `src/sync/dropbox/`   | Dropbox-Anmeldung (PKCE) und API                                                                                             |
| `src/features/`       | Seiten: Start, Betriebstag, Aufträge, Anlagen, Editor, Fuhrpark, Einstellungen                                               |
| `src/ui/`, `src/app/` | Komponenten, Styles, Navigation, Theme, PWA                                                                                  |
| `data/`               | Gleisbibliotheken und Beispielanlagen (Originaldaten, nur lesen)                                                             |
| `branding/`           | Logos, Farben, Grafiken (Quelle für `public/assets/`)                                                                        |

## Veröffentlichung

Jeder Push auf `main` prüft und baut die App und veröffentlicht sie auf GitHub Pages
(`.github/workflows/deploy-pages.yml`).

Änderungswünsche lassen sich als GitHub-Issue mit Label `claude` (oder `@claude` im Text) stellen.
Claude setzt sie auf einem eigenen Branch um, legt den Pull Request an und schaltet Auto-Merge ein
(`.github/workflows/claude.yml`). Jeder Pull Request nach `main` durchläuft die CI
(`.github/workflows/ci.yml`: Typprüfung, Lint, Format, Tests, Build). Erst wenn sie grün ist, mergt
GitHub automatisch, und der Merge veröffentlicht. Dafür nötig: „Allow auto-merge“ in den
Repository-Einstellungen und eine Branch-Regel für `main`, die die Prüfung `check` verlangt.
