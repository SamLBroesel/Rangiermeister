# Arbeitspaket: Schnellere Suche im Solver (Rangiermeister)

**Stand:** umgesetzt am 16.12.2026 (`solver-3`). Ergebnisse und Messwerte:
docs/Phase3-Rangiermodell.md, Abschnitt „Messung der Suche“.

## Ziel
Der Solver soll auf dichten Anlagen deutlich mehr Aufträge entscheiden, also seltener ohne
Ergebnis (UNKNOWN) enden. Dann bietet der Generator auch anspruchsvolle Auftragsarten an
(Zugbildung, Gruppe, Umkehren, Tausch, Wagenart), und Loks gelten seltener vorschnell als
ungeeignet. Das Rangiermodell und seine Regeln bleiben unverändert. Nur die Suche wird
schneller oder klüger.

## Ausgangslage (Stand 15.12.2026, Commit 592d95d)
- Rangiermodell: `src/domain/shunting/state.ts` (`possibleMoves`, Wendehalt-Zustand `turn`,
  Rangierpositionen, Platzmachen anderer Loks), Ziele in `src/domain/shunting/goal.ts`.
- Solver: `src/solver/solver.ts`. Er sucht zuerst in die Breite (30 % des Knotenbudgets) und
  danach bestensuchend mit Fahrten + 2 × `goalDistance`. Standardbudget: 60 000 Knoten, 3 s,
  aufgeteilt auf die Loks. Die Musterlösungen prüft unabhängig davon `src/solver/replay.ts`.
- Generator: `src/generator/orders.ts` (`evaluateCandidate`). Er rechnet je Lok einen Lauf.
  Ist der Auftrag mit einer Lok lösbar, bekommen unentschiedene Loks einen zweiten Lauf mit
  doppeltem Budget.
- Testdaten aus einer echten Anlage: `tests/fixtures/meine-rangieranlage.json`. Das ist eine
  Kopie des Timesavers mit 8 Standorten, drei Loks hintereinander im Lokschuppen und 13 Wagen.
  Test: `tests/meine-rangieranlage.test.ts`.
- Messwerte auf dieser Anlage (seed 7, count 3):
  - Ergebnis: 10 Kandidaten untersucht, 3 gelöst, 7 UNKNOWN, rund 13 s.
  - Selbst mit 400 000 Knoten bleiben etwa die Hälfte der ersten 12 Kandidaten UNKNOWN (single,
    group, train, reverse, type). Gelöste Fälle brauchten teils über 380 000 Knoten
    (swap, 23 Fahrten).

## Verbindliche Regeln (nicht verändern)
- UNKNOWN wird nie angeboten. Jede angebotene Lösung besteht die unabhängige Prüfung in
  `replay.ts`.
- „Kürzeste Lösung“ darf nur behauptet werden, wenn das nachgewiesen ist (`optimal`).
  UNSOLVABLE gilt nur nach erschöpfter Suche.
- Die Regeln des Rangiermodells bleiben gleich: Platzmachen anderer Loks, Wendehalt,
  Rangierpositionen, Gleise nur für Loks, keine eingesperrten Loks am Ende, Fahrregeln der
  Lokeigenschaften über `MoveRule` mit Marke im Suchzustand.
- Solver und Generator bleiben unabhängig von der Oberfläche und laufen im Web Worker.
- Die Ergebnisse sind deterministisch: gleicher Zustand und gleicher Seed ergeben dieselben
  Angebote.
- Bei geändertem Suchverhalten wird `solverVersion` erhöht.

## Mögliche Ansätze (bewerten, messen, das Wirksamste umsetzen)
1. **Makrofahrten:** Wendehalt und erzwungene Weiterfahrt als eine Expansion behandeln, damit
   `turn`-Zwischenzustände nicht einzeln in der Suche landen. Die Lösung enthält weiterhin
   beide Fahrten.
2. **Bessere Schätzfunktion:** zum Beispiel Wagen, die vor geforderten Wagen im Weg stehen,
   falsche Reihenfolgen, nötige Umsetzvorgänge. Eine zulässige untere Schranke wäre ein Bonus
   und würde Optimalitätsaussagen auch in Phase 2 erlauben.
3. **Zustandsreduktion:** unbeteiligte Wagen gleicher Rolle zusammenfassen. Wagen, die im Ziel
   nicht vorkommen, sind austauschbar, solange sie in Standorten stehen. Dazu gehört auch, beim
   Duplikat-Check nach Rollen statt nach Wagenkennungen zu unterscheiden.
4. **Suchverfahren:** gewichtetes A* mit anpassbarem Gewicht, Beam- oder Anytime-Suche,
   bidirektionale Suche, iterativ vertiefend. Dazu ein speicherschonender Zustandsschlüssel,
   etwa gepackt statt als String.
5. **Fahrten vorab beschneiden:** sinnlose Fahrten früh verwerfen, etwa direktes Hin und Zurück
   mit unverändertem Verband.
6. **Budgetverteilung im Generator:** zum Beispiel mehr Budget für Kandidaten, die nur knapp
   gescheitert sind, und weniger für offensichtlich harte. Die Gesamtzeit für Angebote soll
   dabei nicht steigen.

## Vorgehen
1. Ein reproduzierbares Messskript anlegen, zum Beispiel einen Vitest-Benchmark, der nicht im
   normalen Testlauf läuft. Es misst auf `meine-rangieranlage.json`, auf der Testanlage aus
   `tests/fixtures/shuntingLayout.ts` und auf einem kleinen Weichenstraßen-Beispiel. Kennzahlen
   je Auftragsart: gelöst / UNKNOWN / UNSOLVABLE, Knoten, Zeit, Fahrtenzahl. Erst den
   Ausgangswert festhalten.
2. Die Ansätze einzeln messen. Nur übernehmen, was messbar hilft. Die Ergebnisse in
   `docs/Phase3-Rangiermodell.md` (Abschnitt Solver) und in `docs/Machbarkeitspruefung.md`
   dokumentieren, mit Vorher/Nachher-Tabelle.
3. Bestehende Tests anpassen, wo sie konkrete Fahrtenzahlen oder Knotenzahlen erwarten, und
   dabei das Ziel des Tests erhalten. Neue Tests für jede neue Suchtechnik, insbesondere:
   gleiche Lösbarkeit wie die Referenz-Breitensuche auf kleinen Anlagen
   (`tests/shunting.test.ts`, „Vergleich mit Referenzsuche“) und Replay jeder gefundenen Lösung.

## Abnahmekriterien
- Auf `meine-rangieranlage.json` (seed 7) entstehen bei unveränderter Gesamtzeit
  (höchstens etwa 13 s für 3 Angebote) deutlich weniger UNKNOWN. Richtwert: höchstens die
  Hälfte der bisherigen Quote.
- Unter den ersten 3 Angeboten erscheint mindestens eine anspruchsvolle Auftragsart.
- Auf kleinen Anlagen bleiben die kürzesten Lösungen gleich, wo bisher Optimalität
  nachgewiesen war.
- Alle Prüfungen sind grün: `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm test`, `npm run build`, `npx playwright test`.

## Rahmen
- Deutsch, unpersönlicher Stil in UI und Doku.
- Keine Zugangsdaten committen. Der Ordner `sicherung/` bleibt außerhalb des Repositorys.
- Direkt auf `main` committen, Commit-Nachricht mit
  „Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>“, push mit
  `GIT_TERMINAL_PROMPT=0 timeout 120 git push GitHub main`.
- Abschlussbericht: was messbar besser wurde (Tabelle), was nicht geholfen hat und welche
  Grenzen bleiben.

Zwei Hinweise zum Auslösen:
- Messwerte: Die Zahlen beziehen sich auf den Stand 592d95d. Ändert sich bis dahin am Rangiermodell noch etwas, sollte der neue Ausgangswert ohnehin im ersten Schritt gemessen werden. Das ist im Prompt so vorgesehen.
- Richtwerte: Die Abnahmekriterien („höchstens die Hälfte der UNKNOWN-Quote“, „mindestens eine anspruchsvolle Auftragsart“) habe ich als Richtwerte gesetzt. Passen Sie sie gern an Ihre Erwartung an.