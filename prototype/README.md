# Rangiermeister – Phase 0: Design-Dummy

Interaktiver Wegwerf-Prototyp zur Beurteilung von Branding, Bedienkonzept und Navigation.
**Kein Produktcode**: keine Datenbank, kein Datenabgleich, kein Solver, keine echte Spiellogik.
Alle Abläufe sind simuliert und als „Demo“ bzw. „nicht solvergeprüft“ gekennzeichnet.

## Starten

Voraussetzung: Node.js ≥ 24.

```bash
cd prototype
npm install
npm run dev        # Entwicklungsserver, http://localhost:5173
```

Produktionsbuild mit Service Worker (offlinefähig nach dem ersten Laden):

```bash
npm run build
npm run preview    # http://localhost:4173
```

Dropbox (optional): `.env.local` im Projektstamm mit `VITE_DROPBOX_APP_KEY=…`; Einrichtung der
Dropbox-App und Rücksprungadressen in [`../docs/Dropbox.md`](../docs/Dropbox.md).

Weitere Befehle: `npm test`, `npm run lint`, `npm run typecheck`, `npm run format`.

`npm run dev` und `npm run build` erzeugen vorher automatisch die Web-Grafiken
(`scripts/prepare-assets.mjs` → `public/assets/`, gitignored).

## Aufbau

| Pfad              | Inhalt                                                                            |
| ----------------- | --------------------------------------------------------------------------------- |
| `src/app/`        | Routing (Hash), Navigation, Theme, PWA-Update, Demo-Zustand (nur Arbeitsspeicher) |
| `src/components/` | Wiederverwendbare UI-Bausteine, App-Shell, Gleisbelegung, Auftragskarten          |
| `src/pages/`      | Eine Datei je Ansicht                                                             |
| `src/dropbox/`    | Echte Dropbox-Anmeldung (PKCE), API-Zugriff, Verbindungsprüfung – UI-unabhängig   |
| `src/data/`       | Anbindung von `../data` und `../docs` (CSV-, Markdown-Parser), keine Kopien       |
| `src/mocks/`      | Beispielfuhrpark und **simulierte** Aufstellung/Angebote                          |
| `src/model/`      | Vorläufige Ansichtstypen (nicht das Datenmodell aus Phase 1)                      |
| `src/trackplan/`  | Vorläufige Gleisplan-Geometrie (rein, getestet) und SVG-Canvas                    |
| `src/styles/`     | Tokens (abgeleitet aus `branding/colors.css`), Basis, Komponenten, Seiten         |
| `tests/`          | Vitest: Geometrie, Parser, Router, Simulation, Branding-Regeln                    |

Technische Entscheidungen und Befunde: [`../docs/Phase0-Designdummy.md`](../docs/Phase0-Designdummy.md).
