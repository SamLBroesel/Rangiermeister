# Aufstellung (Änderung vom 14.12.2026)

Ersetzt den bisherigen Assistenten (Würfel 7 + W10, ausgeloste Aufstellung) aus
`docs/Phase2-Aufstellung.md`. Entscheidungen des Spielers vom 14.12.2026 sind unten aufgeführt.

## Zustand je Anlage

- Eine Anlage gibt es nur einmal, also hat sie genau einen bekannten Zustand (Store
  `layoutStates`, ID = Anlagen-ID, Datenbank v6). Er wird mit Dropbox abgeglichen und ist Teil
  der Datensicherung. Konkurrierende Änderungen auf zwei Geräten erscheinen wie andere
  Abgleichkonflikte zur Entscheidung.
- Jeder bestätigte Zustand eines Betriebstags wird automatisch zum Zustand der Anlage:
  Aufstellung bestätigt, Auftrag abgeschlossen, Zwischenstand, Korrektur, umgesetztes Ereignis –
  und damit auch der Endzustand.
- Während ein Betriebstag läuft, ist die Aufstellung gesperrt; korrigiert wird im Betriebstag.
- Ohne Betriebstag kann der Plan mit „Als aktuellen Zustand speichern“ übernommen werden, nur nach
  Bestätigung („steht so auf der Anlage“).
- Fahrzeuge, die inzwischen nicht mehr verfügbar oder nicht vermessen sind, werden beim Laden aus
  dem Plan genommen und ausdrücklich gemeldet.

## Ablauf

1. **Anlage wählen.** Jede Karte zeigt, wie viele Loks und Wagen aktuell aufgestellt sind.
2. **Aufstellungsbildschirm.** Er sieht beim Laden und beim Ändern gleich aus; alle Bereiche sind
   aufklappbar:
   1. **Optionen:** Lokeigenschaften (Bonus/positiv und Malus/negativ unabhängig),
      Schwierigkeitsgrad (Schieberegler für die Wagenzahl mit Knopf „Zufällig“, dazu ein kleiner
      Regler für die Loks, Standard 3, höchstens 5), Standorte als Bild mit Namen – Klick graut aus
      bzw. nimmt das zurück.
   2. **Verfügbare Fahrzeuge:** nur Fahrzeuge mit „Verfügbar“ im Fuhrpark, oben Loks, darunter
      Wagen, jeweils mit Bild und Namen; Klick graut aus. Verfügbare, aber unvermessene Fahrzeuge
      werden als „nicht berücksichtigt“ genannt.
   3. **Aufstellplan:** grafischer Plan mit allen Positionen (graue Rechtecke). Grünes Plus =
      Fahrzeug von Hand wählen (Dialog, nur noch nicht aufgestellte, nicht ausgegraute Fahrzeuge);
      belegte Position zeigt das Fahrzeugbild, rotes Kreuz rechts oben entfernt es. Darüber „Alle
      Positionen leeren“ und „Zufällig ergänzen“. Zufälliges Ergänzen sperrt keine Lok ein: Loks
      kommen im gewählten Standort auf den freien Platz nächst der Zufahrt, Wagen nie zwischen eine
      Lok und die Zufahrt (Stumpfgleis). Von Hand eingesperrte Loks werden als Hinweis genannt. Fahrzeuge lassen sich per Ziehen und Ablegen auf
      eine andere Position setzen (belegtes Ziel = Tausch); alternativ antippen bzw. mit Enter
      wählen, dann das Ziel. Dieselben Positionen gibt es aufklappbar als Liste.
      Touchscreen (seit 16.12.2026): Wischen scrollt die Seite. Das Ziehen beginnt erst nach
      kurzem Halten (0,3 s, mit kurzer Vibration, wo das Gerät es kann). Das gezogene Fahrzeug schwebt knapp über dem Finger (Unterkante 24 px über der Fingerstelle, unabhängig vom Maßstab des Plans), abgelegt wird darunter. Halten ohne Bewegung zählt wie Antippen.
      Ist ein Fahrzeug gewählt, hebt sich die Leiste unter dem Plan hervor und bietet „Abbrechen“.
   Derselbe Plan zeigt jede Aufstellung (seit 14.12.2026): Übersicht auf der Betriebstagsseite (nur
   Anzeige) und Zustand erfassen/korrigieren/bestätigen (Verschieben per Ziehen und Ablegen,
   kein Hinzufügen oder Entfernen, weil jedes Fahrzeug des Betriebstags genau einmal stehen muss).
   Abgewählte Standorte erscheinen dort nicht.
3. **Betriebstag starten:** Erst jetzt werden die Eigenschaften verlost. Danach wie bisher real
   aufstellen und bestätigen.

## Regeln

- **Positionen je Standort** = Nutzlänge ÷ Positionslänge (abgerundet); Positionslänge =
  (längstes + zweitlängstes verfügbares Fahrzeug) ÷ 2. An Prellbockgleisen liegt das Raster am Prellbock
  an, sonst an der Zufahrt; Position 1 ist der Zufahrt am nächsten.
- Gespeichert wird weiter als Abstand in mm ab der Zufahrt (Placement); Solver, Generator und
  Spielzustand bleiben unverändert. Ein Fahrzeug steht am Anfang seiner Position, Lücken bleiben.
  Ältere, dichter gepackte Zustände (z. B. Ende eines Betriebstags) erhalten bei Bedarf
  Zusatzpositionen, bis sie geleert werden.
- **Schwierigkeitsgrad:** 1 Wagen bis 80 % der Wagenpositionen auf den gewählten Standorten
  (höchstens so viele, wie Wagen gewählt sind). Vorschlag ohne gespeicherten Wert: Mitte des
  Bereichs.
- **Von Hand** darf jedes Fahrzeug auf jede Position, auch eine Lok auf einem Standort ohne „Loks
  erlaubt“ (nur Hinweis, kein Fehler). Jedes Fahrzeug steht nur einmal.
- **Zufällig ergänzen** füllt bis zum Schwierigkeitsgrad und zur Lokzahl auf; bereits aufgestellte
  Fahrzeuge zählen mit und bleiben stehen. Nur gewählte Standorte und Fahrzeuge; Loks nur auf
  Standorte mit „Loks erlaubt“, Wagen nur auf „Wagen erlaubt“. Ist nichts zu ergänzen, passiert
  nichts; fehlt Platz, gibt es einen Hinweis.
- **Eigenschaften:** beim Start erhält jede aufgestellte Lok mit der eingestellten
  Wahrscheinlichkeit (Basiswert „Loks mit Eigenschaft“, Standard 25 %, Entscheidung 15.12.2026; seit 16.12.2026 unter Einstellungen → Lokeigenschaften statt in der Aufstellung) eine
  eigene aus den eingeschalteten Gruppen (ohne Zurücklegen). Reicht der Vorrat nicht, fahren die
  übrigen ohne Eigenschaft. Sind beide Gruppen aus, fahren die Loks ohne Eigenschaft. Ein Lokwechsel
  durch ein Ereignis vergibt mit derselben Wahrscheinlichkeit eine Eigenschaft.
- **Auftragsangebote:** Die Zahl (1–5, Standard 3) und die angebotenen Schwierigkeiten (Schalter
  „Leichte/Mittlere/Schwere Aufträge“, mindestens einer bleibt an) werden hier festgelegt und
  gelten für den Betriebstag. Improvisation und Plan B dürfen jede Schwierigkeit liefern. (Neutrale Eigenschaften gibt es im Katalog derzeit nicht;
  sie würden mitlaufen, solange eine Gruppe an ist.)
- Zum Starten mindestens eine Lok und ein Wagen.
- **Abgewählte Standorte** sind im Betriebstag quasi nicht vorhanden (Entscheidung 10): Beim Start
  werden sie im Anlagen-Schnappschuss des Betriebstags als gesperrt markiert (`closed`), die Anlage
  selbst bleibt unverändert. Das Rangiernetz führt keinen Fahrweg hinein, hindurch oder heraus,
  und sie sind kein Standort des Netzes. Damit sind sie kein Ziel von Aufträgen, werden in keiner
  Musterlösung befahren (auch nicht zum Zwischenabstellen), zählen nicht als Anschlussgleis oder
  Lokschuppen und erscheinen nicht in Korrektur und Zwischenstand. Ereignisse (Neuzugang) stellen
  dort nichts ab. Szenarien übernehmen den Schnappschuss und damit die Sperre.
- Stehen auf einem abgewählten Standort noch Fahrzeuge, ist der Start gesperrt (Hinweis im
  Bildschirm); das Repository lehnt eine solche Aufstellung zusätzlich ab.

## Entscheidungen (14.12.2026)

1. Endzustand eines Betriebstags = Zustand der Anlage: ja (auch Zwischenstände, Korrekturen).
2. Während eines laufenden Betriebstags keine Änderung der Aufstellung.
3. Loks über einen eigenen kleinen Regler, Standard 3.
4. Lok-/Wagenerlaubnis je Standort genügt; von Hand ist alles erlaubt.
5. „Zufällig ergänzen“ bis zum eingestellten Schwierigkeitsgrad.
6. Eigenschaften erst beim Start; neutrale zählen mit, solange eine Gruppe an ist.
7. Bilder der Standorte = die vorhandenen Standortbilder (Standorteditor), sonst Symbol.
8. Abgleichkonflikt am Anlagenzustand: Entscheidung wie bei anderen Konflikten.
9. Spielmodus, Spielende und Ereignisse stehen als Gruppen in „1. Optionen“ (seit 15.12.2026;
   vorher eigener Bereich „4. Spielregeln“).
10. In der Aufstellung abgewählte Standorte sind in Aufträgen und Szenarien quasi nicht vorhanden.

## Tests

`tests/setup-positions.test.ts` (Positionen, Rundreise Raster ↔ Abstände, Zusatzpositionen,
Schieberegler-Bereich, Ergänzen über 100 Seeds, Eigenschaften, Zustand je Anlage über Bestätigung,
Korrektur, Ende und Speichern), `tests/closed-locations.test.ts` (abgewählte Standorte in Netz,
Generator, Prüfungen und Lokeigenschaften), `tests/sessions.test.ts` (Sperre im Schnappschuss) und `e2e/session.spec.ts`, `e2e/orders.spec.ts` (Ablauf über die
Oberfläche).
