# Phase 1 – Grundlagen, Fuhrpark und Gleisplaneditor

Umfang laut `docs/Entwicklungsphasen.md`: Projektgerüst, PWA, Dexie, Datenmodell, Fuhrpark und
grafischer Anlageneditor samt Validierung.

## Umgesetzt

- **Gerüst:** React 19, TypeScript strict, Vite, vite-plugin-pwa (Update auf Nachfrage), Hash-Routing,
  Hell/Dunkel. Die Module folgen `docs/Architektur.md`. Die Domäne (`src/domain`) ist frei von UI und
  Speicher.
- **Pipeline:** Beide Workflows bauen im Projektstamm. `prototype/` wird nicht mehr veröffentlicht.
- **Speicher:** Dexie-Datenbank `rangiermeister` v1 (Anlagen, Fahrzeuge, Vorlagen, Bilder). Jede
  Änderung prüft die Revision (`ConcurrentEditError` bei paralleler Bearbeitung in zwei Fenstern).
  Gelöscht wird per Tombstone. Bilder werden nach SHA-256 dedupliziert, nur PNG, JPEG oder WebP
  bis 8 MB, geprüft über die Dateisignatur.
- **Fuhrpark:** Loks und Güterwagen, aus der Bibliothek übernommen oder selbst angelegt, mit eigenem
  Foto. Filter nach Achsen, Bauart und Einsatzbereitschaft. Abstellen über „Einsatzbereit“, Löschen
  mit Bestätigung. Mitgelieferte Daten galten als „nicht vermessen“; seit 14.12.2026 ist die
  Bibliothek die Fahrzeugdatenbank des Anwenders mit Längen (docs/Fahrzeugbibliothek.md).
- **Anlagen:** Neue Anlage, Beispiel kopieren (Original bleibt unverändert), umbenennen, löschen mit
  Bestätigung.
- **Editor:**
  - Zeichenfläche mit Zoom und Verschieben (Maus, Rad, zwei Finger).
  - Gleise aus dem Katalog einsetzen. Ein gewählter offener Anschluss ist der Ansatzpunkt, das Bauen
    setzt sich am nächsten freien Anschluss fort.
  - Gleise ziehen: Verbundene Gleise bewegen sich mit und rasten an offenen Anschlüssen ein
    (25 mm, 30°).
  - Drehen, an einem anderen Anschluss ansetzen, lösen, entfernen.
  - Rückgängig und Wiederholen (100 Schritte); Tastatur: Pfeile, R, Entf, Strg+Z/Y.
  - Inspector mit Freihaltebereich; die Gleisliste ist die Alternative zur Zeichenfläche.
  - Standorte mit Zufahrt, Kapazitätshinweis, Grafik und Stellplätzen.
  - Prüfliste hebt die betroffenen Stellen hervor.
  - Automatisch als Entwurf gespeichert (400 ms nach der letzten Änderung, sofort beim Verlassen).
  - Freigabe nur ohne Fehler und mit Bestätigung. Jede spätere Änderung fragt nach und setzt die
    Anlage auf Entwurf zurück.
- **Timesaver:** vollständig ins interne Modell überführt, siehe `docs/Gleisplan-Import.md`.

## Sicherheitsregeln im Code

- Artikel ohne verifizierte Geometrie (`solverEnabled`, Status ≠ review, Anschlüsse vorhanden) sind
  in der Bibliothek gesperrt. `addPiece` verweigert sie auch dann, wenn die UI umgangen wird.
- Abgeleitete Hypothesen (bis 14.12.2026 die DKW G01 im Timesaver, siehe DKW-24624.md) sind ein Prüffehler. Die Freigabe wird im
  Repository erneut geprüft (`ReleaseError`), nicht nur in der UI.
- Beispielanlagen sind schreibgeschützt und werden bei jedem Start aus den Originaldaten erzeugt.

## Bewusst offen / Entwurf

- Kupplungsarten und die Bauart-Vorschläge im Fuhrpark sind Entwurfslisten.
- Fahrzeugnamen aus der Bibliothek sind aus den Grafiken abgeleitete Vorschläge.
- Kapazitäten an Standorten sind nur Hinweise. Maßgeblich wird ab Phase 2 die Längenprüfung.
- Die Bedeutung von Stellplatz-Abständen („mm ab Zufahrt“) wird mit der Aufstellung in Phase 2
  bestätigt.
- Die Lage des Timesavers auf der realen Grundplatte ist unbestätigt (der Plan wird zentriert).
- Export/Import und der Dropbox-Abgleich folgen in Phase 7. In Phase 1 gibt es nur Anmeldung und
  Verbindungstest.

## Tests

- `npm test`: 64 Unit-Tests für Geometrie, Import (50 Verbindungen < 1 mm), Platzieren und Einrasten,
  Standorte, Prüfung, Speicher, Dropbox und Bildpfade.
- `npm run build && npm run test:e2e`: Playwright auf Handy, Tablet und Desktop (lokal mit Edge) mit
  axe-Prüfung WCAG 2 AA. Die E2E-Tests laufen nicht in der Deploy-Pipeline.
