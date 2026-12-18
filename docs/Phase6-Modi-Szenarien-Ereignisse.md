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

Erweiterung 17.12.2026: mitgelieferte und mit Claude generierte Szenarien mit Geschichte,
Schwierigkeit, Dauer, Anzahl gespielt, Bestzeit und Rangliste, siehe docs/Szenarien.md.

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

**Kampagne** (am 18.12.2026 entfernt, siehe docs/Szenarien.md). Eine Folge von mindestens zwei Szenarien. Ein Kapitel ist abgeschlossen, wenn sein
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
„1. Optionen“ (Gruppen „Spielmodus und Spielende“ und „Ereignisse“). Welche Art eintritt,
bestimmen die Häufigkeiten unter Einstellungen → Ereignisse (seit 16.12.2026; Einzelheiten und
Vorgaben in docs/Betriebsbedingungen.md).

**Ablauf:**
- Nie während eines offenen Auftrags. Solange ein Vorschlag offen ist, wird kein Auftrag gewählt;
  das prüfen Oberfläche und Repository.
- Ein Ereignis wird vorgeschlagen und erst nach Bestätigung wirksam. Überspringen ist immer möglich
  und wird nicht bestraft.
- Nicht anwendbare Arten werden beim Ziehen übergangen.

**Ereignisarten:**
- **Lokwechsel / Wagenwechsel:** Ersatz aus dem einsatzbereiten Fuhrpark (vermessene Länge), der
  am selben Standort Platz hat. Er übernimmt die Position des getauschten Fahrzeugs. Beim
  Lokwechsel wird eine noch nicht vergebene Eigenschaft aus den eingeschalteten Gruppen
  (Bonus/Malus) mit der eingestellten Wahrscheinlichkeit gezogen.
- **Ankunft:** ein Wagen aus dem Fuhrpark kommt ans zufahrtferne Ende eines Übergabegleises
  (Standortoption im Anlageneditor) mit Platz; ohne Übergabegleis entfällt sie. Höchstens 80 %
  der Wagenpositionen offener Standorte.
- **Abholung:** der zufahrtferne Wagen eines Übergabegleises verlässt die Anlage; mindestens
  4 Wagen bleiben.

Fahrzeugereignisse ändern Fahrzeuge und Zustand (neue Zustandsrevision). Damit werden alte Angebote
und Lösungen ungültig.

**Atmosphärische Bedingungen:**
- Nachtschicht; die App wechselt für die Dauer in die Nachtansicht und danach zurück.
- Lärmbelästigung (Sound), nur mit Soundlok im Betriebstag; gilt für die Lok des Auftrags.
- Dampfbetrieb, nur mit Rauchlok im Betriebstag; gilt für die Lok des Auftrags.
- Vorbildbetrieb entfiel am 16.12.2026.

Sie gelten je Ereignis zufällig für 1–3 erledigte Aufträge oder bis zum Beenden.
Hardware wird nicht gesteuert.

**Erweiterung 16.12.2026** (Details und Festlegungen: docs/Betriebsbedingungen.md):
- Generalüberholung, Lokschaden, Inspektion, Betriebsstörung, Überhitzung, Einzelgänger, Frisch
  gewartet, Oldtimer-Treffen und Modernisierung wirken auf die Angebote. Der Generator erhält
  dafür ausgesetzte Loks, die Fahrregel „ein Wagen je Fahrt“ und ruhende Eigenschaften.
- Lokschaden und Inspektion fahren die Lok in den Lokschuppen. Diese Änderung am Zustand wird
  erst nach realer Umsetzung bestätigt.
- Nachtruhe, Warnsignal, Schleichfahrt, Handarbeit, Ordnung muss sein und Lokführerwechsel sind
  Hinweise ohne Prüfung im Modell.

## Tests

- `tests/events.test.ts`:
  - Auslösung, Dauer, Anwendbarkeit, Ersatz mit Platzprüfung,
  - Anwenden von Wechsel, Ankunft und Abholung,
  - Spielerwechsel, Szenario-Ende,
  - Erweiterung 16.12.2026: Lokvorgaben, Lokschuppenfahrt, Generalüberholung, Baujahr,
    Ausschlüsse; Generator mit ausgesetzten Loks, Einzelgänger und ruhenden Eigenschaften
    (`tests/order-generator.test.ts`).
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
