# Phase 4 – Lokeigenschaften, Auftragsauswahl, Musterlösung

Stand: 15.12.2026. Die Regeln der Lokeigenschaften sind mit dem Anwender durchgesprochen und
umgesetzt (Entscheidungen in `docs/Lokeigenschaften.md`). Die Oberfläche kennzeichnet nur noch
„Nicht anwendbar“. Die Regelversion (`traitRuleVersion = traits-2`) wird an jedem Angebot
gespeichert.

## Umfang

- **Regelwerk** (`src/domain/traits/traitRules.ts`), unabhängig von der Oberfläche. Je Eigenschaft
  gibt es eine oder mehrere dieser Regeln:
  - Auftragsfilter (die Lok ist für den Auftrag ungeeignet, mit Begründung),
  - Fahrtregel für Solver *und* Replay (`MoveRule`; ihr Zustand ist Teil des Suchschlüssels),
  - Zusatzziel (`vehicleIn`),
  - Verfügbarkeit im Betriebstag (Einsatzzähler),
  - positive Option (Variante des Auftrags).
- **Generator** (`orders-2`): löst jeden Auftrag je Lok unter deren Regeln und spielt die Lösung
  unabhängig nach. Am Angebot stehen die Lösungen je Lok (`solutions`), die geeigneten Loks und die
  ungeeigneten mit Grund (`ineligible`). Ein Auftrag ohne geeignete Lok wird nicht angeboten.
- **Varianten** (`src/generator/variants.ts`): Positive Eigenschaften erzeugen Kandidaten. Jeder
  wird neu gelöst und geprüft, erst dann steht er zur Wahl. Findet sich keine lösbare Variante,
  erscheint ein Hinweis; ein ungeprüfter Auftrag entsteht nie.
- **Standortfunktion** im Editor: Allgemein, Anschlussgleis oder Lokschuppen. Der Lokschuppen ist
  Voraussetzung für „Ölverlust“; „Kurze Reichweite“ braucht seit 15.12.2026 keine Markierung mehr.
- **Auswahl** (`src/storage/orders.ts`, Dexie v3, Store `orders`):
  - Angebotsseite (seit 15.12.2026): Aufträge und Loks als Karten, beide auswählbar; nicht
    passende Gegenstücke sind ausgegraut. „Auftrag mit … übernehmen“ ist erst mit beiden aktiv,
    übernimmt die Lok gleich mit und lässt die übrigen Angebote verfallen. Eine auf der Seite
    eingesetzte Eigenschaft legt die Lok fest.
  - Je Betriebstag ist höchstens ein Auftrag offen. Angebote aus älteren Zustandsrevisionen werden
    abgelehnt.
  - Lokwahl nur unter den geeigneten Loks; ist nur eine geeignet, ist sie vorgewählt.
  - Eine Variante ersetzt die Instanz; der ursprüngliche Auftrag bleibt gespeichert.
  - Einsätze werden geprüft: einmal je Auftrag; Improvisation, Plan B, Meisterdisponent und
    Gelungene Planung einmal je Betriebstag. Nach einem Einsatz steht die Lok fest.
  - Eine verworfene Auswahl ändert den Anlagenzustand nicht. Jede Änderung steht mit
    Historieneintrag in derselben Transaktion.
- **Musterlösung** (optional): Sie gilt für die gewählte Lok und lässt sich schrittweise in
  Worten aufdecken (`describeSolution`). Die Zahl der aufgedeckten Schritte wird gespeichert.
- **Seite „Gewählter Auftrag“** (`#/betriebstag/auftrag`):
  - Lokwahl als Radiogruppe mit Begründung für ungeeignete Loks,
  - Eigenschaft samt Variantensuche im Worker,
  - Musterlösung,
  - „Auswahl verwerfen“.

  Der Betriebstag zeigt außerdem, wie jede Eigenschaft im Spiel umgesetzt wird.

Die Bestätigung der Ausführung, Korrekturen und das Spielende folgen in Phase 5.

## Umsetzung (Stand 15.12.2026)

Allgemein: Positive Eigenschaften setzt man über den Knopf „Einsetzen“ an der Lok ein (beim
gewählten Auftrag; Plan B und Gelungene Planung auf der Angebotsseite in der Lokleiste). Danach
steht die Lok für den Auftrag fest. Varianten entstehen aus dem zuletzt erfassten Zustand; findet
sich keine lösbare Variante, bleibt die Eigenschaft unverbraucht. Negative Eigenschaften schließen
nur aus, wenn der Auftrag mit ihnen nachweislich nicht lösbar ist; Loks mit Fahrtbeschränkung
bekommen dafür einen zweiten Rechenlauf mit größerem Budget.

Stand 18.12.2026: Der Knopf „Einsetzen“ ist eine Messingplakette unten auf der Lokkarte
(`branding/icons/plakette.png`), beim laufenden Auftrag und in der Auftragsauswahl. Ohne Wahl
(Tauschen, Austauschen, Freie Fahrt, ein Wagen oder ein Standort) wird sofort eingesetzt; das
Fenster zeigt nur den Fortschritt. Mit Wahl (Meisterdisponent, Zuordnungen, mehrere Wagen oder
Standorte, Plan B) öffnet sich ein Fenster mit den Optionen; Übernehmen bestätigt, Abbrechen
schließt ohne Verbrauch. Eine verbrauchte Eigenschaft trägt den roten Stempel „Bereits
eingesetzt“ (einmal pro Betriebstag: ab dem Einsatz überall; einmal pro Auftrag: im laufenden
Auftrag). Der Bereich „Lokeigenschaften im Spiel“ unter dem Anlagenplan entfällt; der Verlauf
öffnet sich über den Knopf „Verlauf“ im Kopf der Betriebstagsseite in einem eigenen Fenster.

| Nr. | Eigenschaft | Digitale Umsetzung |
|---|---|---|
| 01 | Flexible Kupplung | Für einen genannten Wagen zufällig einen anderen aus seinem Gleis losen (sofort übernommen) |
| 02 | Disponent | Einen Standort gegen einen gewichtet gezogenen anderen ersetzen (sofort übernommen) |
| 03 | Ortskenntnis | Start und Ziel tauschen (Einzel, Gruppe); Wagen nach gleicher oder nächster Lage |
| 04 | Improvisation | Einmal je Betriebstag ein komplett neuer, mit der Lok lösbarer Auftrag |
| 05 | Zugbildner | Zugbildung: Reihenfolge der Wagen beliebig (Ziel `frontSet`) |
| 06 | Plan B | Einmal je Betriebstag: erledigter Auftrag mit gleichen Standorten neu aufgebaut |
| 07 | Taktiker | Liste aller lösbaren Rollenzuordnungen (Einzel, Gruppe, Sammeln) |
| 08 | Meisterdisponent | Einmal je Betriebstag: je Standort eine Alternative, Wahl über Kacheln |
| 09 | Umsetzprofi | Umsortieren: jede andere Reihenfolge als zu Beginn (Ziel `reordered`) |
| 10 | Gelungene Planung | Einmal je Betriebstag: alle Angebote neu, nur mit dieser Lok lösbar |
| 11 | Schwacher Motor | Höchstens zwei Wagen je Fahrt (geschoben und gezogen zusammen) |
| 12 | Ölverlust | Lok endet im Lokschuppen; ohne Lokschuppen wirkungslos |
| 13 | Starrer Rangierer | Fahrregel: einen Wagen oder die ganze Gruppe nehmen, einen oder alle stehen lassen |
| 14 | Kurze Reichweite | Ungeeignet, wenn die geforderten Wagen aus mehr als einem Standort kommen |
| 15 | Schwere Kupplung | Keine Fahrt mit genau einem Wagen; Begleitwagen erlaubt |
| 16 | Rangierpause | Nach zwei erledigten Aufträgen Pause bis zum Auftrag einer anderen Lok |
| 17 | Begrenzter Kraftstoff | Höchstens drei erledigte Aufträge je Betriebstag |
| 18 | Spezialist | Nur Aufträge mit genau einem Wagen; Hilfsfahrten erlaubt |
| 19 | Rangiergang | Höchstens ein Wagen je Fahrt |

Bei 16 und 17 entfällt die Sperre, wenn keine andere Lok einsetzbar ist; die Lokwahl zeigt dann
einen Hinweis.

## Offene Fragen

Keine. Die früheren Fragen sind mit dem Durchgang vom 15.12.2026 entschieden (12: nur markierte
Lokschuppen; 14: Quellgleise statt Anschlussgleise; 16: zwei beliebige Aufträge; 18: Hilfsfahrten
erlaubt; 02/08: Standortkarten je Stellplatz). Doppelte Eigenschaften kommen nicht vor.

## Tests

- `tests/traits.test.ts`:
  - jede Fahrtregel in Solver und Replay, Filter, „nicht anwendbar“, Einsatzzähler,
  - Eignung je Lok im Generator,
  - Varianten je Option,
  - Schrittbeschreibung.
- `tests/orders-repo.test.ts`:
  - Auswahl, Revisionsprüfung, Lokwahl, Einsatzgrenzen je Auftrag und Betriebstag,
  - Verwerfen ohne Zustandsänderung.
- `e2e/orders.spec.ts`: Übernahme, aufgedeckter Schritt, Neuladen, Verwerfen, axe-Prüfung.
