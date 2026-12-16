# Phase 3 – Rangierdomäne, Solver, Replay, Generator und Schwierigkeitsfilter

Umfang laut `docs/Entwicklungsphasen.md`: Rangierdomäne, Solver, Replay, Generator und
Schwierigkeitsfilter. Grundlage sind `docs/Machbarkeitspruefung.md` und `docs/Auftragsgenerator.md`.
Grundsatz: keine unbewiesenen Aufträge.

## Rangiermodell (`src/domain/shunting/`)

- **Abschnittsnetz** (`network.ts`): Ein Abschnitt ist eine maximale Kette von Gleisen mit genau
  einem Fahrweg. Abschnitte enden an Weichen, Kreuzungen und Standortgrenzen.
  - Kapazität = Summe der Katalog-Fahrwege minus Freihaltebereiche, abgerundet. Für Standorte ist
    das genau die Nutzlänge aus Phase 2.
  - Fahrstraßen führen von einem Abschnittsende über Weichen und Kreuzungen, nur entlang gültiger
    Katalog-Fahrwege und ohne Spitzkehre. Sie dürfen weitere Abschnitte durchqueren, die dann frei
    sein müssen. Keine Weiche wird doppelt befahren.
  - Rundfahrten zurück in denselben Abschnitt sind ausgeschlossen. Das ist eine Vereinfachung in
    die sichere Richtung.
- **Zustand** (`state.ts`): je Abschnitt die Fahrzeugfolge. Positionen in mm werden innerhalb
  eines Abschnitts nicht geführt, nur Reihenfolge und Gesamtlänge.
- **Fahrt:** Eine Lok verlässt ihren Abschnitt über ein Ende.
  - Alles zwischen Lok und diesem Ende schiebt sie mit, dahinter zieht sie 0…n Wagen.
  - Der Verband muss danach vollständig in den Zielabschnitt passen.
  - Andere Loks werden weder geschoben noch geschleppt. Stehen zwischen der Lok und dem
    Ausfahrende nur andere Loks, gilt sie trotzdem als frei: Die anderen Loks machen Platz und
    stehen danach wieder im Gleis. Dieses Umparken gehört nicht zum Auftrag und ist keine Fahrt der
    Musterlösung. Steht auch nur ein Wagen dazwischen, ist die Lok nicht frei (Entscheidung
    15.12.2026, `solver-2`; Suche seit 16.12.2026 `solver-3`).
  - Wendehalt: Zum Richtungswechsel darf ein Verband in jeden Abschnitt fahren, in den er
    zusätzlich zu dem, was dort schon steht, ganz hineinpasst (also hinter die Weiche). Die
    Schalter „nur Loks“ und „Wagen erlaubt“ spielen dafür keine Rolle. Darf er dort nicht stehen
    bleiben, fährt danach genau derselbe Verband wieder heraus (Zustand `turn`); eine Lösung endet
    nie so. In der Musterlösung steht dann „… hält dort nur zum Wenden“.
  - Weichenstellungen sind kein Zustand, weil auf Weichen nie Fahrzeuge stehen bleiben.
- **Ziele** (`goal.ts`): Wagenfolgen je Standort, gezählt ab der Zufahrt (vorderster = der Zufahrt
  nächster Wagen).
  - Arten: vorne (`front`), hinten (`back`), genau (`exact`, leer = freiräumen), enthält
    (`contains`).
  - Immer gilt zusätzlich: Am Ende stehen alle Fahrzeuge in Standorten.
  - Abstellen: in Standorten (Wagen nicht auf Gleisen nur für Loks) und zwischendurch auf
    Rangierpositionen. Rangierpositionen sind automatisch alle weichenfreien Abschnitte ohne
    Standort, in die mindestens der kürzeste Wagen passt (Kennung `rangier-<erstes Gleisstück>`).
    Sie gehören nicht zur Aufstellung, sind nie Auftragsziel und am Ende eines Auftrags leer.
  - Zwischenstand erfassen: Dort erscheinen die Rangierpositionen im Gleisplan und dürfen belegt
    werden. Beim Abbrechen, beim Erledigen und bei einer Korrektur ohne offenen Auftrag stehen alle
    Fahrzeuge in Standorten; Verwerfen ist gesperrt, solange Fahrzeuge auf Rangierpositionen
    stehen.
  - Keine eingesperrte Lok (Regel des Anwenders, 15.12.2026): Eine Lok ist eingesperrt, wenn
    zwischen ihr und jeder Zufahrt ihres Abschnitts (Ende ohne Prellbock) Wagen stehen, die sie
    gerade nicht bewegt; Loks dazwischen zählen nicht. Auch am Prellbock ist sie dann eingesperrt.
    Während einer Fahrt kann das nicht passieren (sie fährt über eine Zufahrt ein, davor stehen
    nur ihre eigenen Wagen). Geprüft wird deshalb der Endzustand jedes Auftrags, für alle Loks:
    Weder die fahrende Lok noch eine stehende Lok darf dann eingesperrt sein; ausgenommen sind nur
    unbeteiligte Loks, die es schon zu Beginn waren. Solver (`trappedLocos`) und Replay
    (`newlyTrappedLoco`) prüfen das unabhängig. Folge: Ohne Umfahrung kann eine Lok, die auf der
    Weichenseite ihrer Wagen steht, Wagen nicht in ein Stumpfgleis bringen, da sie lokvoran
    einziehen müsste.
  - Nicht genannte Wagen dürfen bewegt werden und beliebig in Standorten stehen (Spielregeln
    „Betrieb“).

## Solver (`src/solver/solver.ts`)

- Zuerst Breitensuche mit einem Teilbudget. Findet sie eine Lösung, ist die Fahrtenzahl im Modell
  nachgewiesen minimal („kürzeste im Modell“).
- Danach eine gerichtete Bestensuche. Ihre Lösungen werden nicht als kürzeste bezeichnet.
  Seit 16.12.2026 (`solver-3`, Arbeitspaket „Schnellere Suche“):
  - **Makrofahrten** (nur mit einer Lok): Ein Suchschritt ist „beliebig viele Leerfahrten, dann
    eine Fahrt mit Wagen“. Die Leerfahrten werden innerhalb des Schritts vollständig durchsucht.
    Die Lösung enthält weiterhin jede Fahrt einzeln, und eine erschöpfte Suche bleibt ein
    Unlösbarkeitsnachweis.
  - **Schätzwert:** Fahrten + 3 × (falsch stehende Zielpositionen + Wagen, die dabei im Weg
    stehen). Im Weg stehen am Ziel fremde Wagen auf den geforderten Plätzen (bei „hinten“ alle
    tieferen) und am Herkunftsort fremde Wagen zwischen Zielwagen und Zufahrt.
  - **Zustandsschlüssel:** kurze Kürzel statt UUIDs. Wagen, die im Ziel nicht vorkommen, stehen
    dort nur mit ihrer Länge, weil gleich lange austauschbar sind; die Fahrregeln der
    Lokeigenschaften hängen nur von Anzahlen ab. Unveränderte Abschnitte übernimmt der Nachfolger.
- Ergebnisse:
  - **SOLVED:** Lösung gefunden.
  - **UNSOLVABLE:** nur, wenn eine Suche alle erreichbaren Zustände erschöpft hat.
  - **UNKNOWN:** Knoten- oder Zeitbudget erschöpft (Startwert 3 s je Kandidat). Solche Aufträge
    werden nie angeboten.
- Kanonischer Zustandsschlüssel; deterministische Nachfolgerreihenfolge.

## Messung der Suche (16.12.2026)

Messskript: `SOLVER_BENCH=1 SOLVER_BENCH_OUT=<datei> npx vitest run tests/bench`. Es läuft nicht
im normalen Testlauf. `solver.bench.test.ts` misst feste Kandidaten und den Generator,
`variants.bench.test.ts` vergleicht Suchvarianten.

**Kandidaten mit festem Budget** (erste Lok, je Kandidat 100 000 Knoten, ohne Zeitgrenze):

| Anlage | Ausgang (bis 15.12.2026) | Neu |
|---|---|---|
| Meine Rangieranlage, 24 Kandidaten | 12 gelöst, 12 UNKNOWN, 56 s | 15 gelöst, 9 UNKNOWN, 39 s |
| Testanlage Weiche, 2 Gleise | 16 gelöst (alle kürzest) | 16 gelöst (gleich, alle kürzest) |
| Testanlage kurzes Ausziehgleis | 3 gelöst, 13 UNSOLVABLE | 3 gelöst, 13 UNSOLVABLE |

**Generator** (Meine Rangieranlage, 3 Angebote, Standardbudget; untersucht / UNKNOWN / Zeit):

| Seed | Ausgang (Vitest) | Neu (Vitest) | Neu (Node) |
|---|---|---|---|
| 7 | 10 / 7 / 16,8 s | 4 / 1 / 5,9 s | 4 / 1 / 4,1 s |
| 8 | 7 / 4 / 13,6 s | 4 / 1 / 2,9 s | 4 / 1 / 1,5 s |
| 9 | 4 / 1 / 5,8 s | 6 / 3 / 6,8 s | 3 / 0 / 6,0 s |
| 10 | – | 6 / 3 / 9,9 s | 6 / 3 / 7,4 s |
| 11 | – | 4 / 1 / 6,6 s | 4 / 1 / 6,5 s |

Ausgang im Node-Lauf, Seeds 7–11: 23 von 38 untersuchten Kandidaten UNKNOWN (60 %), 4–19 s.
Neu: 6 von 21 (29 %), 1,5–7,4 s. Jede der fünf Angebotsrunden enthält mindestens eine
anspruchsvolle Art (Einzeltransport nach hinten, Tausch, Umkehren, Sammeln, Bauart, Gruppe).
Seed 9 hängt von der Rechengeschwindigkeit ab, weil dort die Zeitgrenze je Lok greift.

**Was gewirkt hat:**
- Schätzwert mit Wagen im Weg: Ein Einzeltransport nach hinten, der vorher über
  900 000 Knoten brauchte, ist nach 18 000–35 000 Knoten gelöst.
- Makrofahrten: Jeder Suchschritt ändert die Wagenlage, die Schätzung kann so führen.
- Budgetverteilung im Generator: allein schon 53 % statt 60 % UNKNOWN. Zusammen mit der neuen
  Suche 29 %.
- Kurze Schlüssel: etwa 25 % weniger Zeit je Knoten.

**Was nicht geholfen hat:**
- Höheres Gewicht allein (2 → 4, 5 oder 8) mit der alten Schätzung.
- Zustandsreduktion gleich langer unbeteiligter Wagen: kaum weniger Knoten, weil solche Wagen in
  erreichbarer Tiefe selten die Plätze tauschen. Sie bleibt, weil sie korrekt ist und die
  Schlüssel kürzt.
- Makrofahrten mit mehreren Loks gleichzeitig: Die Leerfahrten aller Loks blähen jeden Schritt
  auf. Daher gelten sie nur mit einer Lok; der Generator rechnet ohnehin je Lok.
- Kürzen von Leerfahrtfolgen in fertigen Lösungen: Es fand nichts zu kürzen und wurde nicht
  übernommen.

**Grenzen:**
- Die gerichtete Suche findet teils längere Lösungen als nötig (zum Beispiel 20 Fahrten). Da die
  Schwierigkeit an der Fahrtenzahl hängt, kann sie dann zu hoch ausfallen. Kürzeste Lösungen
  werden weiterhin nur aus der Breitensuche behauptet.
- Manche Aufträge bleiben auf dichten Anlagen unentschieden, etwa zwei Wagen ganz nach hinten in
  ein volles Übergabegleis (über 2 Millionen Knoten ohne Ergebnis). Sie werden nicht angeboten.

## Unabhängige Prüfung (`src/solver/replay.ts`)

Jede Lösung wird ab dem Ausgangszustand nachgespielt. Die Prüfung ist unabhängig vom Solver
geschrieben:
- Der Fahrweg wird Stück für Stück gegen die Gleisverbindungen und die Katalog-Fahrwege geprüft.
- Durchfahrene Abschnitte müssen frei sein, keine Weiche wird doppelt befahren.
- Die Kapazität des Ziels wird aus dem Katalog neu berechnet.
- Geschobene und gezogene Fahrzeuge müssen Wagen sein.
- Am Ende muss das Zielprädikat erfüllt sein.

Ein Angebot entsteht nur, wenn dieses Replay besteht.

## Generator (`src/generator/orders.ts`, `orderText.ts`)

- **Familien:** Einzeltransport (vorderster, hinterster oder n-ter Wagen von vorn, nie
  „mittlerer“), Gruppentransport (2–3 Wagen in unveränderter Reihenfolge), Tausch, Reihenfolge
  umkehren, Freiräumen, Sammeln, Zugbildung (3 Wagen in fester Reihenfolge) und Bauart sammeln.
- **Pipeline:** Kandidaten werden aus dem bestätigten Zustand gebildet und per Seed reihum über
  die Familien gemischt. Bereits erfüllte Ziele werden verworfen.
  - Jeder Kandidat wird je Lok allein gelöst. Geeignete Loks sind die, mit denen er lösbar ist.
    Die Musterlösung ist die kürzeste unter ihnen.
  - Budget je Kandidat (seit 16.12.2026): 90 000 Knoten und 3 s, je Lok ein Drittel
    (30 000 Knoten, 1 s), Breitensuche 15 %. Bleibt eine Lok ohne Fahrtbeschränkung
    unentschieden, solange noch keine Lösung vorliegt, werden die übrigen Loks für diesen
    Kandidaten nicht mehr gerechnet. Die gesparte Zeit geht in weitere Kandidaten.
- **Schwierigkeit (Entwurf):** bis 4 Fahrten leicht, 5–10 mittel, darüber schwer.
  - „Fahrt“ heißt: eine Lok bewegt sich von Gleis zu Gleis.
  - Gibt es keine Kürzeste-Aussage, kann die Einstufung zu hoch ausfallen.
- **Filter:** Filter und Dublettenprüfung (über die Zielsignatur) sind eingebaut. Werden weniger
  Angebote gefunden als gewünscht, zeigt die App transparent weniger an.
- **Reproduzierbarkeit:** Seed, Generator- und Solverversion sowie die Ausgangsrevision werden mit
  jedem Angebot gespeichert. Gleicher Seed bei gleichem Knotenbudget ergibt gleiche Angebote.
- Anlagen mit nicht verifizierter Geometrie (`derivedPorts`, z. B. die Doppelkreuzungsweiche des
  Timesavers) werden abgelehnt.

## Oberfläche

- `#/betriebstag/auftraege` („Aufträge anzeigen“ im laufenden Betriebstag).
- Der Generator läuft im Web Worker (`src/workers/orders.worker.ts`) mit Fortschritt und Abbruch.
- Kein Schwierigkeitsfilter im Betriebstag mehr: Zahl der Angebote und angebotene Schwierigkeiten
  kommen aus der Aufstellung (fest je Betriebstag, Entscheidung 15.12.2026);
  der Seed ist fest je Betriebstag, Zustand und Zahl der Aufträge. Den Knopf „Neue Angebote“ gibt
  es seit 15.12.2026 nicht mehr (nur noch über die Eigenschaft „Gelungene Planung“).
- Angebote erscheinen als Spielkarten (Vorderseite branding/backgrounds/Kartenfront.png,
  seit 14.12.2026): Nummer, Schwierigkeitsplakette, Auftragsart, Standorte mit ihrer Grafik
  (Bilder bündig, Namen dürfen umbrechen), Text und Wagenbilder. Lösungsnachweis und geeignete
  Loks werden weiter geprüft bzw. bei der Lokwahl gezeigt, stehen aber nicht auf der Karte; der
  Auftragstext steht nicht zusätzlich über der Karte.
- Auf Standorten nur für Loks („Wagen erlaubt“ aus) werden keine Wagen abgestellt: Sie sind kein
  Auftragsziel für Wagen. Mit Wagen darf ein Verband dort nur zum Wenden halten (siehe oben), und
  das Replay lehnt Abweichungen ab.
- Rangierpositionen können später auch im Anlageneditor festgelegt werden; bisher werden sie
  automatisch abgeleitet.
- Lokeignung: Ist ein Auftrag mit einer Lok lösbar, bekommen Loks ohne Ergebnis (Budget erschöpft)
  einen zweiten Lauf mit doppeltem Budget, bevor sie als ungeeignet gelten (15.12.2026).
- Testdaten aus einer echten Anlage: `tests/fixtures/meine-rangieranlage.json` (Kopie des
  Timesavers mit acht Standorten, drei Loks hintereinander im Lokschuppen, 13 Wagen).

## Bewusst offen

- Entkupplungsstellen und Kupplungstypen sind nicht modelliert. Kuppeln gilt überall als möglich,
  bis die reale Anlage vermessen ist.
- Lokwechsel innerhalb eines Auftrags unterstützt der Solver bereits technisch (mehrere Loks als
  Akteure). Der Generator nutzt bisher nur je eine Lok.
- Die Schwellen der Schwierigkeit sind anhand von Testspielen zu kalibrieren.

## Tests

- `tests/shunting.test.ts`:
  - Netz und Fahrwege, Orientierung ab der Zufahrt, Schieben und Ziehen, Längenprüfung.
  - Vergleich mit einer erschöpfenden Referenzsuche: kürzeste Lösung zu jedem erreichbaren Zustand.
  - UNSOLVABLE nach erschöpfter Suche, UNKNOWN bei Knoten- und Zeitbudget.
  - Replay weist manipulierte Lösungen, falsche Ausgangszustände und zu kurze Ziele zurück.
- `tests/order-generator.test.ts`:
  - Nur nachgespielte, nicht erfüllte Angebote.
  - Determinismus je Seed, Filter und transparente Unterzahl.
  - Lokeignung (eine lange Lok scheitert am Ausziehgleis).
  - Ablehnung unverifizierter Geometrie, Gesamtbudget, Texte aller Familien.
- `e2e/orders.spec.ts`: Weichenanlage über die Oberfläche bauen und freigeben, Betriebstag
  bestätigen, Angebote erzeugen, Filter „Leicht“ anwenden, neu laden.
