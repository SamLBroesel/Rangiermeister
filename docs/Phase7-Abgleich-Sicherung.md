# Phase 7 – Dropbox-Abgleich, Datensicherung, Offline und Veröffentlichung

Stand: Phase 7 abgeschlossen. Grundlage: `docs/Architektur.md` („Sync-Protokoll“, „Sicherheit“),
`docs/Datenmodell.md`, `docs/Dropbox.md`, `docs/Testkonzept.md`.

## Datensicherung (Einstellungen → Datensicherung)

- **Export**: eine JSON-Datei `rangiermeister-sicherung-JJJJ-MM-TT.json` (Format
  `rangiermeister-backup`, Version 1) mit allen Nutzerdaten: Anlagen, eigene Vorlagen, Fahrzeuge,
  Betriebstage, Aufträge, Historie, Szenarien, Kampagnen (inklusive Tombstones) und alle Fotos als
  Base64. Dropbox-Zugangsdaten liegen im eigenen Token-Speicher, nicht in der Datenbank, und sind
  nie enthalten (E2E-geprüft). Die mitgelieferte Beispielanlage ist nicht Teil der Sicherung; sie
  wird immer aus den Originaldaten erzeugt.
- **Import**: höchstens 100 MB; JSON, Format, Version und jede Zeile werden mit zod geprüft;
  Bilder nach Dateisignatur (PNG/JPEG/WebP), Größe und SHA-256 (= ID). Sicherungen aus einer
  neueren App-Version werden abgelehnt. Danach erscheint eine **Vorschau** je Datenart (neu,
  aktueller, gleich, lokal neuer, Konflikt), erst nach Bestätigung wird in **einer Transaktion**
  übernommen.
- **Zusammenführen** (Standard): höhere Revision gewinnt, lokal neuere Stände bleiben. Gleiche
  Revision mit anderem Inhalt ist ein Konflikt: Lokale Daten bleiben; ein Betriebstag aus der Datei
  wird als **beendete Konfliktkopie** („(Konfliktkopie)“) samt seiner Aufträge und Historie
  übernommen – zwei Rangierzustände werden nie gemischt. Es bleibt höchstens ein laufender
  Betriebstag (ein lokal laufender hat Vorrang).
- **Alles ersetzen**: löscht alle Nutzerdaten und übernimmt die Datei (eigener Warnhinweis).

## Dropbox-Abgleich (Einstellungen → Dropbox → Abgleich)

Ablage im App-Ordner:

| Pfad                          | Inhalt                                                         |
| ----------------------------- | -------------------------------------------------------------- |
| `/sync/manifest.json`         | Commit: je Entität `tabelle/id` → Hash, Revision, Tombstone; Bild-IDs |
| `/sync/objects/<sha256>.json` | Inhalt einer Entität (kanonisches JSON), unveränderlich         |
| `/sync/assets/<sha256>.json`  | Bild (Base64, wie im Export), unveränderlich                    |

Ablauf eines Abgleichs (`src/sync/syncEngine.ts`):

1. Manifest mit Revision lesen (fehlt es: leerer Stand).
2. Je Entität Drei-Wege-Vergleich: lokal (L), Dropbox (R), letzter gemeinsamer Stand (B, Store
   `syncMeta`). L = R gleich; nur lokal geändert → hochladen; nur in Dropbox geändert → übernehmen;
   beide geändert → Konflikt. Unabhängige Änderungen verschiedener Entitäten werden so
   zusammengeführt.
3. Alle herunterzuladenden Inhalte werden vorab geladen und geprüft (Prüfsumme, Schema, ID).
4. Inhalte und Bilder zuerst hochladen (inhaltsadressiert, `add`), dann das Manifest **bedingt**
   auf die gelesene Revision (`update`). Hat ein anderes Gerät inzwischen committet, wird neu
   gelesen und erneut verglichen (bis zu dreimal); nichts wird blind überschrieben.
5. Übernahme lokal in einer Transaktion. Hat sich eine Entität zwischenzeitlich lokal geändert,
   wird sie nicht überschrieben (nächster Abgleich).

Konflikte:

- **Betriebstag** (gleichzeitig auf zwei Geräten weitergespielt): Die lokale Partie bleibt und wird
  hochgeladen; die Dropbox-Partie wird lokal als beendete Konfliktkopie erhalten, ihre neuen
  Aufträge und Historieneinträge wandern an die Kopie (die Originale werden als Tombstone
  zurückgeschrieben, damit sie auf dem anderen Gerät nicht an der weitergeführten Partie hängen).
  Beide Spielstände bleiben vollständig in der Historie.
- **Alle anderen** (auch Löschung gegen Änderung): werden unter „Abgleich“ aufgelistet; der Spieler
  wählt „Diese Version behalten“ oder „Dropbox-Version übernehmen“. Bis dahin bleibt die lokale
  Version unverändert.

Wann abgeglichen wird (`src/sync/syncService.ts`): manuell („Jetzt abgleichen“), 3 s nach dem
Start, nach der Anmeldung, alle 5 Minuten, wenn das Gerät wieder online ist und bei Rückkehr ins
Fenster. Nach Fehlern wartet der automatische Abgleich exponentiell (30 s bis 30 min, Dropbox-
`Retry-After` wird beachtet). Status, letzter Abgleich, Ergebnis und Fehlertext sind sichtbar.
Offline bleibt die App vollständig nutzbar; Änderungen werden beim nächsten Abgleich übertragen
(die „Warteschlange“ ist der Unterschied zum gemeinsamen Stand, kein eigener Speicher).
Abmelden löscht nur die Zugangsdaten, nie lokale Daten.

Datenbank: Version 5 ergänzt `syncMeta` (gemeinsamer Stand je Entität) und `syncConflicts`.
Historieneinträge haben optional `deleted` (nur beim Verschieben an eine Konfliktkopie).

## Offline und Updates

- Service Worker (Workbox, vite-plugin-pwa) cacht App-Shell, Schriften, Grafiken und die
  Gleisbibliothek beim ersten Laden; danach läuft die App ohne Netz (E2E: Start, Beispielanlage mit
  54 Gleisen, Einstellungen offline).
- Updates werden nur **mit Zustimmung** aktiviert (`registerType: 'prompt'`, Hinweis
  „Eine neue Version ist verfügbar“ mit „Aktualisieren“ / „Später“). Ein Update in einem anderen
  Fenster mit neuer Datenbankversion zeigt „Bitte diese Seite neu laden“.
- Relative Basis (`./`): funktioniert unter dem GitHub-Pages-Unterpfad.

## Veröffentlichung

`.github/workflows/deploy-pages.yml`: Jeder Push auf `main` führt Typprüfung, Lint, Format,
Unit-Tests und Build aus und veröffentlicht `dist/` auf GitHub Pages. Der Dropbox-App-Key kommt aus
einer Repository-Variable oder einem Secret (`DROPBOX_APP_KEY`), nie aus dem Code; ohne Key läuft
der Build mit einer Warnung ohne Dropbox. Die Playwright-Tests laufen lokal (`npm run test:e2e`
nach `npm run build`). Die CSP erlaubt nur die eigene Herkunft und die beiden Dropbox-API-Hosts.

## Tests

- `tests/backup.test.ts`: Rundreise inkl. Tombstones und Bildern, Zusammenführen nach Revision,
  Betriebstag-Konfliktkopie, Ersetzen, Ablehnung ungültiger/neuerer/beschädigter Dateien.
- `tests/sync.test.ts` (simulierter App-Ordner mit Revisionen und strengen Konflikten): Hoch-/
  Herunterladen, unabhängige Änderungen, Konflikt mit Entscheidung, Löschung gegen Änderung,
  Betriebstag-Konfliktkopie mit Aufträgen, gleichzeitiger Commit, veraltete Manifest-Revision,
  Netzwerkabbruch ohne Datenverlust, Bilder.
- `e2e/backup.spec.ts`: Export → alle Daten löschen → Import mit Vorschau (alle drei Geräte,
  axe), Offline nach Erstladen.

## Offene Punkte

- Der Abgleich mit einem echten Dropbox-Konto wurde nicht automatisiert getestet (nur mit dem
  simulierten App-Ordner); bitte einmal mit zwei Geräten bzw. Browsern prüfen.
- Alte Objekte in `/sync/objects` werden nicht aufgeräumt (unkritisch, klein); eine Bereinigung
  kann später ergänzt werden.
- Bilder werden nur hinzugefügt, nie aus Dropbox gelöscht.
