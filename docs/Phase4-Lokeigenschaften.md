# Phase 4 – Lokeigenschaften, Auftragsauswahl, Musterlösung

Stand: 11.12.2026. Alle digitalen Regeln für Lokeigenschaften sind **Entwurf** (vgl.
`docs/Lokeigenschaften.md`). Die Oberfläche kennzeichnet sie als „Regel-Entwurf“ oder „Nicht
anwendbar“. Die Regelversion (`traitRuleVersion = traits-1`) wird an jedem Angebot gespeichert.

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
- **Standortfunktion** im Editor: Allgemein, Anschlussgleis oder Lokschuppen. Sie ist
  Voraussetzung für „Kurze Reichweite“ und „Ölverlust“.
- **Auswahl** (`src/storage/orders.ts`, Dexie v3, Store `orders`):
  - „Diesen Auftrag übernehmen“ lässt die übrigen Angebote verfallen.
  - Je Betriebstag ist höchstens ein Auftrag offen. Angebote aus älteren Zustandsrevisionen werden
    abgelehnt.
  - Lokwahl nur unter den geeigneten Loks; ist nur eine geeignet, ist sie vorgewählt.
  - Eine Variante ersetzt die Instanz; der ursprüngliche Auftrag bleibt gespeichert.
  - Einsätze werden geprüft: einmal je Auftrag, Improvisation und Plan B einmal je Betriebstag.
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

## Interpretationen (Entwurf, zu bestätigen)

| Nr. | Eigenschaft | Digitale Umsetzung |
|---|---|---|
| 01 | Flexible Kupplung | Einzelauftrag: anderer Wagen aus demselben Quellstandort |
| 02 | Disponent | Ein Standort des Auftrags wird neu gezogen; der erste lösbare gilt |
| 03 | Ortskenntnis | Quelle und Ziel tauschen (Einzel- und Gruppenauftrag) |
| 04 | Improvisation | Einmal je Betriebstag ein anderer geprüfter Auftrag |
| 05, 10 | Information | Nr. 10 „Gelungene Planung“: mindestens zwei Angebote zur Wahl |
| 06 | Plan B | Einmal je Betriebstag; die Auswahl folgt mit dem Auftragsabschluss (Phase 5) |
| 07 | Taktiker | Alle lösbaren Vertauschungen der Auftragsstandorte |
| 08 | Weitblick | Je Standort ein zusätzlicher zufälliger Kandidat; alle lösbaren Kombinationen |
| 09 | Umsetzprofi | Beim Umsortieren eine frei gewählte andere Zielreihenfolge |
| 11 | Schwacher Motor | Höchstens zwei Wagen je Fahrt (geschoben und gezogen zusammen) |
| 12 | Ölverlust | Die Lok muss am Auftragsende im Lokschuppen stehen; ohne Lokschuppen nicht anwendbar |
| 13 | Starrer Rangierer | Ungeeignet, wenn ein genannter Wagen weder vorne noch hinten steht |
| 14 | Kurze Reichweite | Höchstens ein Anschlussgleis je Auftrag befahren; ohne Markierung nicht anwendbar |
| 15 | Schwere Kupplung | Keine Fahrt mit genau einem Wagen |
| 16 | Rangierpause | Nach zwei aufeinanderfolgenden erledigten Aufträgen setzt die Lok einen aus |
| 17 | Kraftstoffmangel | Höchstens drei erledigte Aufträge je Betriebstag |
| 18 | Spezialist | Nur Aufträge mit genau einem genannten Wagen; nur dieser darf bewegt werden |

## Offene Fragen

1. Nr. 12: Gilt „Lokschuppen“ auch für ein Abstellgleis, wenn die Anlage keinen Schuppen hat?
2. Nr. 14: Zählt das Befahren desselben Anschlussgleises mehrfach als ein Gleis? Umgesetzt ist
   das Zählen verschiedener Gleise.
3. Nr. 16: Beginnt die Pause nach zwei Aufträgen in Folge mit derselben Lok oder nach zwei
   Aufträgen insgesamt? Umgesetzt ist: in Folge.
4. Nr. 18: Darf der Spezialist andere Wagen zwischendurch schieben? Umgesetzt ist: nein, um auf
   der sicheren Seite zu bleiben.
5. Nr. 02/08: Wie werden Standortkarten am realen Tisch gezogen? – *Entschieden (14.12.2026): je
   Standort so viele Karten wie Stellplätze (Nutzlänge ÷ längstes Fahrzeug des Betriebstags);
   Gleise mit mehr Plätzen werden entsprechend häufiger gezogen. Umgesetzt mit `drawOrder` und
   `locationCardCounts`, abgewählte Standorte haben keine Karte.*
6. Zuordnung der Eigenschaft bei mehreren Loks mit derselben Eigenschaft: Einsätze zählen je
   Eigenschaft, nicht je Lok.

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
