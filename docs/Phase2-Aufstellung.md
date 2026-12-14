# Phase 2 – Spielaufbau, Positionen, Längenprüfung, Snapshot und Wiederaufnahme

> Hinweis: Der Aufstellungsablauf wurde am 14.12.2026 ersetzt, siehe `docs/Aufstellung.md`.

Umfang laut `docs/Entwicklungsphasen.md`: Spielaufbau, Positionszuweisung, Längenprüfung, Snapshot
und Wiederaufnahme. Regeln: `docs/Spielregeln.md` (Vorbereitung).

## Umgesetzt

- **Nutzlänge je Standort** (`src/domain/track/locationGeometry.ts`):
  - Ein Standort ist eine einfache Gleiskette ohne Weichen und Kreuzungen. Sie wird ab der Zufahrt
    bis zum Prellbock, zum offenen Ende oder zum Übergang ins Nachbargleis durchlaufen.
  - Länge = Summe der Katalog-Fahrwege. Die Nutzlänge zieht davon die Freihaltebereiche der
    beteiligten Gleise ab (abgerundet auf ganze mm).
  - Die Anlagenprüfung meldet als Fehler: Zufahrt fehlt, Zufahrt führt nach innen, Weiche im
    Standort, Lücke in der Kette, Stellplatz jenseits der Nutzlänge. Fehlende Stellplätze sind ein
    Hinweis.
  - Der Editor zeigt die Nutzlänge je Standort an.
- **Aufstellung** (`src/generator/setup.ts`): reine Funktion, deterministisch je Seed.
  - Standard sind 3 Loks mit je einer zufälligen, eindeutigen Eigenschaft und 7 + W10 Wagen.
  - Den W10 würfelt die App, oder ein echter Würfel wird eingetragen; eine 0 zählt als 10.
  - Die Wagen werden ohne Zurücklegen nach Achszahl gewichtet gezogen (zweiachsig gegen übrige,
    Standard 60:40). Ist eine Kategorie leer, wird aus der anderen gezogen.
  - Stellplätze werden zufällig und eindeutig vergeben, Lok- und Wagenstellplätze getrennt.
  - Längenprüfung je Standort: Die Fahrzeuge stehen zuerst an ihren Stellplätzen. Ein Fahrzeug
    rückt nur nach hinten, wenn das vordere länger ist. Passt das nicht, werden die Lücken unter
    Erhalt der Reihenfolge geschlossen, am Prellbock anliegend bzw. ab der Zufahrt. Passt es auch
    dann nicht, wird neu gezogen (höchstens 50 Versuche).
  - Fehlen Fahrzeuge oder Plätze, gibt es nie einen stillen Ausgleich. Die UI bietet die mögliche
    Zahl ausdrücklich an („Mit 3 Wagen aufstellen“).
- **Unabhängige Prüfung** (`src/domain/session/setupCheck.ts`): Sie prüft eindeutige Fahrzeuge und
  Plätze, passende Rollen, keine Überlappung, keine Überlänge und eindeutige Eigenschaften. Sie läuft
  in Tests über 200 Seeds und vor jedem Speichern.
- **Teilnahme:** Nur einsatzbereite Fahrzeuge mit gemessener Länge nehmen teil. Ausgeschlossene
  Fahrzeuge werden mit Grund angezeigt.
- **Betriebstag** (`src/storage/sessions.ts`, Dexie v2 mit den Stores `sessions` und `history`):
  - Entwurf: Anlage (nur freigegebene, fehlerfreie), beteiligte Fahrzeuge und Eigenschaften werden
    eingefroren. Spätere Änderungen an den Stammdaten wirken nicht auf die Partie.
  - Bestätigung („steht so auf der Anlage“): erst dann verbindlich, Zustandsrevision 1. Die Änderung
    und der Historieneintrag laufen in einer Transaktion.
  - Es gibt höchstens einen laufenden Betriebstag. Ein neuer Entwurf ersetzt einen alten.
    Revisionen werden geprüft.
  - Wiederaufnahme nach Neuladen: Die Startseite zeigt „Aufstellung fortsetzen“ bzw.
    „Betriebstag fortsetzen“.
  - Beenden mit Bestätigung. Die Partie bleibt im Verlauf erhalten.
- **UI:**
  - Assistent: Anlage → Fahrzeuge & Regeln → Aufstellung (Vorschau, neu auslosen).
  - Die Seite „Betriebstag“ zeigt je Standort die Fahrzeuge ab der Zufahrt (Position 1 = vorderster)
    mit Position in mm sowie die Loks mit Eigenschaftstext.
  - In der unteren Navigation sind Loks und Wagen als „Fuhrpark“ zusammengefasst.

## Bewusst offen / Entwurf

- Der Anteil 60:40 ist ein Entwurfswert.
- „Positionen in mm ab der Zufahrt“ meint das zufahrtseitige Fahrzeugende. Fahrzeuglängen gelten
  über Puffer ohne zusätzlichen Kupplungsabstand.
- Den Freiraum für Lok und Rangierbewegungen prüft in Phase 2 noch niemand. Das übernimmt der Solver
  in Phase 3. Eine Aufstellung ist damit keine Lösbarkeitsaussage.
- Lokstellplätze dürfen in Standorten mit Wagenstellplätzen liegen. Die Längenprüfung zählt dann
  beide.
- Modi außer Solo, Spielende-Bedingungen, Korrektur und Zwischenzustände folgen in Phase 5 und 6.
- Der Timesaver war wegen der ungeklärten DKW-Geometrie gesperrt. Seit dem 14.12.2026 ist die DKW
  freigegeben (DKW-24624.md); eine Kopie braucht nur noch Standorte.

## Tests

- Unit:
  - Nutzlänge (Prellbock, Freihaltebereich, Zufahrt-, Weichen- und Lückenfehler).
  - W10-Grenzen inklusive 0 → 10.
  - Determinismus und 200 Seeds ohne Verstoß.
  - Ausdrückliche Unterbelegung, keine passende Aufstellung, Achsgewichtung mit Ausweichen,
    Lückenschluss.
  - Betriebstag: nur freigegebene Anlagen, Einfrieren, ungültige Aufstellung, Bestätigung mit
    Historie, Revisionskonflikt, Entwurf ersetzen, zweiter Betriebstag gesperrt, Neuladen, Beenden.
- E2E (`e2e/session.spec.ts`), komplett über die Oberfläche: Anlage bauen und freigeben, Fahrzeuge
  vermessen, 7 + 10 Wagen ablehnen, 3 Wagen annehmen, bestätigen, neu laden, fortsetzen, beenden.

## Änderung: dynamische Positionen (Issue #1)

Feste Wagen- und Lokstellplätze entfallen. Je Standort gibt es zwei unabhängige Optionen
„Wagen erlaubt“ und „Loks erlaubt“ (`allowWagons`, `allowLocomotives`). Der Generator verteilt
Fahrzeuge anhand der bekannten Längen zufällig auf passende Standorte und stellt sie dort lückenlos
auf (am Prellbock anliegend bzw. ab der Zufahrt). Der Anteil zwei-/vierachsiger Wagen entfällt.
Ältere Anlagen ohne diese Optionen leiten sie aus ihren früheren Stellplatzrollen ab; die alten
Stellplätze werden nicht mehr ausgewertet. Maßgeblich bleibt die unabhängige Prüfung
(`checkPlacements`): erlaubte Art, keine Überlappung, keine Überlänge.
