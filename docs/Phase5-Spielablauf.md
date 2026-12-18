# Phase 5 – Spielablauf, Korrektur, Historie, Spielende, Solo und freier Betrieb

Stand: 11.12.2026.

## Ablauf

1. **Betriebstag einrichten.** Im Assistenten wählst du zusätzlich den Modus und das Spielende:
   - Modus: Solo oder freier Betrieb.
   - Spielende: frei, nach n erledigten Aufträgen (1–50) oder nach einer Dauer in Viertelstunden
     (15–480 min).

   Die Dauer ist eine Spielendebedingung, keine Wertung.
2. **Auftrag wählen** (Phase 4). Ist das Spielende erreicht, gibt es keine neuen Angebote; die
   Auswahl wird auch im Repository abgelehnt.
3. **Real rangieren.** Danach erfasst der Spieler den Istzustand mit der Zustandserfassung
   (`StateEditor`): Aufstellplan wie beim Aufstellen, Fahrzeuge per Ziehen und Ablegen bzw.
   Antippen und Ziel umsetzen und umsortieren (belegtes Ziel = Tausch). Daraus folgt
   einer von drei Schritten:
   - **Auftrag ausgeführt:** Geprüft wird die gerade erfasste Aufstellung, so wie sie in der
     Erfassung steht (auch ungespeichert). Sie ist das reale Bild der Anlage und wird nie verändert
     (Entscheidung 17.12.2026). Erfüllt sie das Auftragsziel (einschließlich Zusatzziel wie
     „Ölverlust“), ist der Auftrag erledigt und die Aufstellung gilt wie erfasst. Sonst bleibt der
     Auftrag offen und eine Warnung nennt die nicht erfüllten Bedingungen. Wer genau wie in der
     Musterlösung rangiert hat, kann deren Endzustand in der Lösungshilfe ausdrücklich in die
     Erfassung übernehmen; automatisch wird nichts vorbelegt. Die Prüfung läuft in der Oberfläche und unabhängig davon noch
     einmal im Repository. Nach dem Erledigen geht es im normalen Betriebstag zurück zur
     Betriebstagsseite mit der Anlage; neue Angebote erst über „Aufträge anzeigen“. Im Szenario geht
     es direkt zum nächsten Szenarioauftrag bzw. zum Abschluss (Entscheidung 18.12.2026).
   - **Zwischenstand erfassen:** Der Zustand wird verbindlich (neue Zustandsrevision). Der Auftrag
     wird mit unverändertem Ziel im Worker neu gelöst und geprüft (`reevaluateOffer`). Ergebnis ist
     entweder eine neue Musterlösung je Lok, der Hinweis „Ziel bereits erreicht“ oder der ehrliche
     Hinweis, dass es keine geprüfte Lösung gibt.
   - **Auftrag abbrechen:** Der erfasste Istzustand wird verbindlich; die reale Anlage wird nicht
     zurückgesetzt.
4. **Korrektur ohne offenen Auftrag:** „Zustand korrigieren“ auf der Betriebstagsseite. Im freien
   Betrieb heißt der Schritt „Zustand erfassen“, Aufträge sind dort optional. Neue Revisionen
   machen alte Angebote und Lösungen ungültig.
5. **Beenden** geht nur ohne offenen Auftrag: abschließen oder abbrechen, dann beenden. Die
   Oberfläche und das Repository prüfen das beide.
6. **Historie** (`#/historie`, Kachel auf der Startseite): alle Betriebstage mit Modus,
   Spielende, Loks, Aufträgen (Nr., Text, Lok, Status) und Ereignissen. Punkte gibt es nicht.

**Plan B** (Eigenschaft 06): In der Auftragsübersicht lässt sich ein erledigter Auftrag mit
unverändertem Ziel neu prüfen. Ist er mit der Plan-B-Lok lösbar, kann er einmal je Betriebstag
übernommen werden.

## Datenmodell

- `Placement.slotId` ist nach dem Rangieren leer. Maßgeblich ist die Folge je Standort; die
  Positionen werden dicht ab der Zufahrt gepackt. Das Rangiermodell kennt ohnehin nur Folge und
  Länge.
- Die Belegungsprüfung erfasster Zustände nutzt dieselbe Kapazität wie das Rangiermodell.
- `Session.mode`: `'solo' | 'free'`. `settings.endCondition` ist optional; ältere Betriebstage
  gelten als „frei“. Es gibt keine Schemaänderung der Datenbank.
- `OrderRecord.resolved`: neu berechnete Lösungen samt Zustandsrevision. `currentSolutions` liefert
  die zum aktuellen Zustand passenden Lösungen oder `null` (= veraltet).
- Neue Historienaktionen: `orderCompleted`, `orderAborted`, `stateRecorded`, `stateCorrected`.

## Grenzen und offene Punkte

- Zwischenstände werden auf Standort-Ebene erfasst. Fahrzeuge außerhalb von Standorten, etwa auf
  dem Ausziehgleis, lassen sich nicht erfassen. Bitte für die Erfassung in Standorte stellen.
- Die Bestätigung ist eine Selbstauskunft. Die App prüft den erfassten Zielzustand, nicht die
  reale Anlage.
- Die Rangierpause (Eigenschaft 16) zählt erledigte Aufträge „in Folge“ nach Abschlussreihenfolge.
  Abgebrochene Aufträge zählen nicht.

## Tests

- `tests/game-state.test.ts`: Spielende, Folgen ↔ Stellplätze, Zustandsprüfung, Ziel in Worten,
  Neu-Lösen.
- `tests/orders-repo.test.ts` („Spielablauf“): Abschluss nur bei erfülltem Ziel,
  Zustandsprüfung, Zwischenstand und neu berechnete Lösungen, Abbruch, Beenden nur ohne offenen
  Auftrag, Spielende sperrt Auswahl, Plan B.
- `e2e/orders.spec.ts`: Spielende nach einem Auftrag. Ablauf: wählen, verwerfen, wählen,
  Zwischenstand, Abschluss, Spielende, beenden, Historie; dazu axe-Prüfungen.
