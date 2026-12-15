# Phase 6 – Abwechselnd, kooperativ, Szenarien/Kampagnen, Betriebsbedingungen

Stand: 11.12.2026. Spielerwechsel, Kampagnenregeln sowie Rhythmus und Dauer von Ereignissen sind
**Entwurfswerte** (docs/Spielregeln.md, docs/Betriebsbedingungen.md) und in der Oberfläche als
Entwurf gekennzeichnet.

## Modi

| Modus | Umsetzung |
|---|---|
| Solo | wie Phase 5 |
| Abwechselnd | 2–6 Spieler (Namen optional, sonst „Spieler n“), ein gemeinsamer Anlagenzustand. Der Spieler am Zug wechselt nach jedem erledigten Auftrag. Abbruch und Verwerfen wechseln nicht. Der Name wird am Auftrag gespeichert und in Historie und Auftragsansicht angezeigt. |
| Kooperativ | Spielerliste ohne Zugfolge; Aufträge und Loks werden gemeinsam gewählt. |
| Frei | wie Phase 5 |
| Szenario | feste Startlage und Auftragsfolge, siehe unten |

Alle Modi laufen offline.

## Szenarien und Kampagnen (Dexie v4: `scenarios`, `campaigns`)

**Anlegen.** In der Historie lässt sich ein bestätigter Betriebstag mit mindestens einem erledigten
Auftrag als Szenario speichern:
- Startlage = bestätigte Aufstellung,
- Schritte = erledigte Aufträge in Reihenfolge,
- Anlage, Fahrzeuge und Eigenschaften werden eingefroren.

Betriebstage mit Fahrzeugereignissen lassen sich nicht speichern, weil die Startlage dann nicht
eindeutig ist.

**Starten.** Unter `#/szenarien` entsteht ein Aufstellungsentwurf. Ihn bestätigst du wie jeden
Betriebstag erst nach der realen Aufstellung. Geprüft werden die Anlage (`validateLayout`) und die
Startlage (Vollständigkeit und Belegung wie im Rangiermodell).

**Spielen.** Angeboten wird nur der nächste Schritt. Er wird mit unverändertem Ziel aus dem
aktuellen Zustand neu gelöst und geprüft (`reevaluateOffer`). Dann gibt es drei Fälle:
- Lösbar: übernehmen. Das Repository prüft Schritt und Ziel.
- Ziel schon erfüllt: „Als erfüllt weiter“.
- Nicht lösbar: Zustand korrigieren oder ausdrücklich überspringen.

Ungeprüfte Schritte werden nie angeboten. Mit dem letzten Schritt ist das Spielende erreicht.

**Kampagne.** Eine Folge von mindestens zwei Szenarien. Ein Kapitel ist abgeschlossen, wenn sein
Betriebstag beendet ist und alle Schritte erledigt oder übersprungen sind. Beim nächsten Kapitel
kann der Endzustand des vorigen ausdrücklich übernommen werden. Voraussetzung: gleicher
Anlageninhalt und gleiche Fahrzeuge (`takeoverProblem`). Andernfalls startet das Kapitel mit der
Startlage des Szenarios, und der Grund wird angezeigt.

## Betriebsbedingungen und Ereignisse

Optional und standardmäßig aus; sie werden im Assistenten eingeschaltet.

**Auslösung** (geändert am 15.12.2026): zufällig mit einstellbarer Wahrscheinlichkeit (Standard
25 %), wahlweise zu Beginn und nach jedem erledigten Auftrag; „Ereignis ziehen“ im Betriebstag
jederzeit. Alte Betriebstage werden umgerechnet: zu Beginn = 100 % nur zu Beginn, nach je N =
100/N % nach jedem Auftrag, manuell = 0 %. Eingestellt wird in der Aufstellung unter
„1. Optionen“ (Gruppen „Spielmodus und Spielende“ und „Ereignisse“).

**Ablauf:**
- Nie während eines offenen Auftrags. Solange ein Vorschlag offen ist, wird kein Auftrag gewählt;
  das prüfen Oberfläche und Repository.
- Ein Ereignis wird vorgeschlagen und erst nach Bestätigung wirksam. Überspringen ist immer möglich
  und wird nicht bestraft.
- Nicht anwendbare Arten werden beim Ziehen übergangen.

**Ereignisarten:**
- **Lokwechsel / Wagenwechsel:** Ersatz aus dem einsatzbereiten Fuhrpark (vermessene Länge), der
  am selben Standort Platz hat. Er übernimmt die Position des getauschten Fahrzeugs. Beim
  Lokwechsel wird eine noch nicht vergebene Eigenschaft gezogen.
- **Ankunft:** ein Wagen aus dem Fuhrpark kommt ans zufahrtferne Ende eines Standorts mit Platz.
  Bevorzugt sind Standorte mit der Funktion „Anschlussgleis“; ein eigenes „Übergabegleis“ ist
  nicht modelliert.
- **Abholung:** ein Wagen verlässt die Anlage; mindestens ein Wagen bleibt.

Fahrzeugereignisse ändern Fahrzeuge und Zustand (neue Zustandsrevision). Damit werden alte Angebote
und Lösungen ungültig.

**Atmosphärische Bedingungen:**
- Nachtschicht.
- Soundbetrieb, nur mit Soundlok.
- Dampfbetrieb, nur mit Rauch; mit Hinweis auf Herstellerangaben und Belüftung.
- Vorbildbetrieb.

Sie gelten für eine einstellbare Zahl erledigter Aufträge (Entwurf: 2) oder bis zum Beenden.
Hardware wird nicht gesteuert.

## Tests

- `tests/events.test.ts`:
  - Auslösung, Dauer, Anwendbarkeit, Ersatz mit Platzprüfung,
  - Anwenden von Wechsel, Ankunft und Abholung,
  - Spielerwechsel, Szenario-Ende.
- `tests/orders-repo.test.ts` („Phase 6“):
  - Spieler am Auftrag,
  - Ereignisse: Sperren und Revision,
  - Szenario: speichern, starten, Schrittfolge, Überspringen,
  - Kampagne mit Übernahme.
- `e2e/orders.spec.ts`: Betriebstag als Szenario speichern, starten, bestätigen, Szenarioauftrag
  geprüft angeboten (axe).

## Offene Fragen

1. Abwechselnd: Soll auch ein abgebrochener Auftrag den Spieler wechseln?
2. Kampagne: Sollen Loks und Eigenschaften zwischen Kapiteln gleich bleiben (bisher: aus dem
   Szenario)?
3. Ereignisse: Häufigkeit, Dauer und Gewichtung der Arten; braucht die Anlage ein ausgewiesenes
   Übergabegleis für Ankünfte?
