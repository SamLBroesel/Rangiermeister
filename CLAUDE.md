# Rangiermeister – verbindliche Entwicklungsanweisung
Lies zuerst docs/Anforderungen.md, branding/Branding.md und docs/Entwicklungsphasen.md. Alle weiteren Fachdocs sind ergänzend verbindlich, als Entwurf markierte Entscheidungen nicht eigenmächtig festschreiben.

## Phase Einrichtung ##
In dieser Phase soll nur die Einrichtung des Projektes geschehen. Das heißt Grundgerüst erstellen, GitHub Pipelines erstellen (wie im Projekt ReDo, also mit push auf main soll auch gebaut und depoyed werden zusätzlich dazu der claude workflow). Einrichten der Dropbox Verbindung. Erst nach Abnahme der Einrichtung starten wir mit Phase 0

## Phase 0 als zweites
Erstelle einen interaktiven React/TypeScript/Vite-Dummy mit Beispieldaten, hell/dunkel, Start, Fuhrpark, Anlageneditor, Setup und Auftrag. Nutze branding/ als Quelle. Keine echte Fachlogik, DB oder Dropbox in Phase 0. Stoppe nach Präsentation und warte auf ausdrückliche Freigabe. Der mitgelieferte HTML-Mockup ist Referenz, kein fertiger React-Code.

## Ab Phase 1
React, TypeScript strict, Vite, Dexie, vite-plugin-pwa/Workbox, GitHub Pages, GitHub Actions, CSS-Variablen. Offline-first, kein Backend, Dropbox optional via PKCE. Deutsch. Keine Hardwaresteuerung, keine KI-Pflicht, keine Punkte. Solver und Generator unabhängig von UI; jeder angebotene Auftrag braucht validierte Musterlösung. UNKNOWN niemals freigeben. Änderungen an realem Zustand nur nach Bestätigung. Tests und Dokumentation pro Phase; keine unbestätigten Annahmen über reale Anlage. Verwende bestehende Grafiken, prüfe Alpha und Beschriftung. Keine Zugangsdaten committen.

## Tickets (GitHub-Issues)
- Ein Issue mit Label `claude` oder `@claude` (`.github/workflows/claude.yml`) ist der Auftrag, die Änderung auf einem eigenen Branch zu committen, zu pushen, selbst den Pull Request anzulegen und Auto-Merge einzuschalten.
- Vor dem Commit `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` und `npm run build`. Nicht grün → nicht committen, sondern im Issue sagen, was fehlt.
- Nur Fertiges committen. Rückfragen, offene Entscheidungen und Vorschläge gehören als Kommentar ins Issue, nicht als Commit (ein Commit wird nach grüner CI automatisch veröffentlicht).
- `gh pr create --base main --title "<Titel des Issues>" --body "Closes #<Nummer> …"` (Text: was sich für den Nutzer ändert, was von Hand zu prüfen ist, am Ende „🤖 Generated with [Claude Code](https://claude.com/claude-code)“), danach `gh pr merge <Nummer> --auto --squash --delete-branch`. Gibt es für den Branch schon einen offenen Pull Request (`gh pr list --head <Branch>`), nur weitere Commits pushen.
- Niemals direkt auf `main` pushen und nie ohne `--auto` mergen. GitHub mergt erst, wenn die CI (`.github/workflows/ci.yml`) grün ist; der Merge veröffentlicht.
- Im Abschlusskommentar im Issue kurz sagen, was sich ändert, was von Hand zu prüfen ist, und den Link zum Pull Request nennen.


## Vorhandene Gleisbibliotheken und Beispielanlagen ##
Gleisbibliotheken
Unter "data/track-systems/" befinden sich die mitgelieferten Gleissysteme.

Die erste verfügbare Gleisbibliothek ist Märklin C-Gleis für Spur H0:
- "data/track-systems/maerklin-c/catalog.json"
- "data/track-systems/maerklin-c/icons/"

Die Bibliothek enthält Artikelnummern, Gleisgeometrien, Anschlusskoordinaten, Fahrwege und SVG-Miniaturgrafiken.

Die vorhandenen Daten sind als Grundlage für den grafischen Gleisplaneditor zu verwenden. Gleisgeometrien dürfen nicht ohne nachvollziehbaren Grund neu definiert werden.

Weitere Gleissysteme müssen später ergänzt werden können.

Beispielanlagen
Unter "data/example-layouts/" befinden sich die mitgelieferten Beispielanlagen.

Die erste Beispielanlage ist der Timesaver René Helbig:
- "data/example-layouts/timesaver/layout-glp-import.json"
- "data/example-layouts/timesaver/pieces.csv"

Die Anlage besteht aus 54 Gleiselementen und besitzt eine Grundfläche von 1940 × 600 mm.

Die Daten wurden aus einer GLP-Projektdatei extrahiert und mit der originalen Stückliste abgeglichen.

Die Anlage soll bereits in Phase 0 als Beispieldatensatz für die Darstellung des Gleisplaneditors verwendet werden.

In Phase 1 ist die Anlage vollständig in das interne Datenmodell zu überführen. Dabei sind insbesondere die Koordinatentransformation, Anschlussgeometrien und Gleisverbindungen zu überprüfen.

Noch nicht verifizierte Gleisgeometrien dürfen nicht ungeprüft für den Rangieralgorithmus freigegeben werden.

Mitgelieferte Beispielanlagen sollen durch den Benutzer kopiert, bearbeitet und als eigene Anlagen gespeichert werden können. Die Originaldaten bleiben unverändert.