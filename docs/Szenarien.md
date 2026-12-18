# Szenarien

Stand 18.12.2026. Ergänzt docs/Phase6-Modi-Szenarien-Ereignisse.md.

Ein Szenario erzählt eine kleine Geschichte: Einleitung, eine feste Folge aufeinander aufbauender
Aufträge mit je einem kurzen Geschichtstext und ein Abschluss. Startlage und Aufträge sind
vorgegeben; eine Auswahl gibt es nicht. Jedes Szenario hat eine Schwierigkeit und eine geschätzte
Dauer, damit sich eines passend auswählen lässt.

## Herkunft

| Herkunft | Entsteht | Löschbar |
| --- | --- | --- |
| Mitgeliefert | `data/scenarios/*.json`, beim Öffnen der Szenarienseite geprüft und übernommen | nein |
| Mit Claude generiert | Szenarienseite → „Szenario generieren“ | ja |
| Aus Betriebstag | Historie → gespielten Betriebstag als Szenario speichern | ja |

Entscheidung 17.12.2026: Szenarien sind an eine feste Anlage und feste Fahrzeuge gebunden (Kopie im
Szenario, wie bisher). Das erste mitgelieferte Szenario „Montagmorgen an der Übergabe“ ist für
„Meine Rangieranlage“ und den Fuhrpark des Anwenders geschrieben. Zum schnellen Ausprobieren gibt
es dort zusätzlich „Testfahrt: ein Wagen“ (1 Auftrag, 1 Lok, 1 Wagen, 3 Fahrten).

Am 17.12.2026 kamen 30 weitere Szenarien für dieselbe Anlage und denselben Fuhrpark dazu: je 10
leicht, mittel und schwer, 30 bis 90 Minuten. Die Abläufe hat ein Generator aus der Anlage und den
Bauarten der Wagen gebaut. Seine Regeln:

- jeder Wagen kommt nur an eine passende Ladestelle;
- kein Wagen kehrt an einen Ort zurück, an dem er schon stand;
- kein Wagen wird in zwei aufeinanderfolgenden Schritten bewegt;
- Freiräumen und Umdrehen höchstens einmal je Szenario.

Die Geschichten sind von Claude geschrieben. Jedes Szenario ist mit beiden Budgets geprüft (Vorbereiten
und Spielen); `tests/scenarioLibrary.test.ts` prüft alle Vorlagen mit dem Spielbudget.

Die Szenarienseite bereitet fehlende oder veraltete Vorlagen in zwei Warteschlangen vor, nicht alle
gleichzeitig, damit das Gerät nicht für jede Vorlage einen eigenen Rechenvorgang startet. „Testfahrt“
und „Montagmorgen an der Übergabe“ kommen zuerst. Die mitgelieferten Szenarien stehen nach
Schwierigkeit (leicht, mittel, schwer) und Dauer sortiert.

Mitgelieferte Vorlagen enthalten eine Kopie von Anlage und Fahrzeugen. Beim Übernehmen gelten die
aktuelle Anlage (gleiche ID, freigegeben) und die aktuellen Fahrzeuge; nur wenn sie fehlen, gilt die
Kopie. Ein Fahrzeug, das im Fuhrpark nicht einsatzbereit ist, macht das Szenario unbrauchbar (Hinweis
auf der Karte). Eine neue Version der Vorlage (`version`) ersetzt die Übernahme; gespielte Läufe
bleiben erhalten.

## Kampagnen (entfernt)

Entscheidung 18.12.2026: Kampagnen werden nicht benötigt und sind aus der App entfernt (Oberfläche,
Anlegen, Kapitelstart mit Übernahme des Endzustands). Die Tabelle `campaigns` bleibt in Datenbank,
Abgleich und Sicherung, damit vorhandene Daten und ältere Sicherungen lesbar bleiben; die App legt
keine Kampagnen mehr an und zeigt sie nicht an.

## Abgleich zwischen Geräten

Alle Szenarien (mitgeliefert, mit Claude generiert, aus Betriebstag) samt Läufen werden über Dropbox
abgeglichen wie alle anderen Daten (Tabelle `scenarios`).

- Mitgelieferte Szenarien haben eine feste ID (`builtin-<builtInId>`), damit jedes Gerät dasselbe
  Szenario anlegt. Ältere Stände mit zufälliger ID werden beim Öffnen der Szenarienseite unter der
  festen ID zusammengeführt (Läufe aller Kopien, Kopien als Tombstone).
- Wurde ein Szenario auf zwei Geräten zwischen zwei Abgleichen geändert (etwa auf beiden gespielt),
  gibt es keine Rückfrage: Der neuere Stand gilt, die Läufe beider Seiten bleiben erhalten (je
  Betriebstag einmal, nach Ende sortiert und neu nummeriert). Löschung gegen Änderung bleibt ein
  Konflikt, den der Spieler entscheidet.
- Der Claude-API-Key und der zuletzt eingegebene Ranglistenname bleiben auf dem Gerät.

## Szenariobeschreibung

`src/domain/session/scenarioDefinition.ts` – dasselbe Format für Vorlagen und für Claude:

- `title`, `intro`, `outro`
- `locomotives`: Fahrzeug-IDs der Loks (ohne Lokeigenschaft)
- `start`: je Standort die Fahrzeuge ab der Zufahrt (Loks und Wagen)
- `steps`: je Schritt `story` und ein fachliches Ziel `goal`

Ziele: `single` (Wagen an die vorderste bzw. hinterste Position), `group` (2–4 Wagen geschlossen von
einem Standortende in einen anderen Standort), `swap`, `reverse`, `clear`, `collect`, `train` (Zug ab
der Zufahrt, optional Reihenfolge beliebig) und `type` (alle Wagen einer Bauart). Herkunft und
Position leitet die App aus dem Zustand vor dem Schritt ab und bildet daraus die bekannten
Auftragsparameter und -texte.

## Prüfung (Musterlösung je Schritt)

`src/generator/scenarioCompile.ts`, im Web Worker:

1. Fahrzeuge und Standorte bekannt, jedes Fahrzeug höchstens einmal, alle Loks in der Startlage,
   keine Wagen auf Lokgleisen, keine Überbelegung.
2. Jeder Schritt wird aus dem Endzustand der Musterlösung des vorigen Schritts mit dem Solver gelöst
   und per Replay geprüft (gleiche Regeln wie im Auftragsgenerator). Nicht lösbar, im Budget
   unentschieden (UNKNOWN) oder vorab schon erfüllt → das Szenario ist ungültig und wird nicht
   gespeichert.
3. **Zugestellte Wagen bleiben stehen**: Was ein Schritt zustellt, muss in späteren Schritten am Ende
   wieder im selben Standort stehen, außer ein Schritt bewegt den Wagen ausdrücklich. Die Bedingung
   steht im Ziel und im Auftragstext („Bereits zugestellt und am Ende wieder an ihrem Platz: …“).
   Ohne diese Regel löste die Musterlösung die Geschichte zwischendurch auf (z. B. ein zugestellter
   Kesselwagen am Schüttgutterminal).

Beim Spielen wird jeder Schritt wie bisher aus dem tatsächlichen Zustand neu gelöst und geprüft.

## Schwierigkeit und Dauer (Entwurf)

- Schwierigkeit: Grenzen wie bei einem Auftrag (bis 4 Fahrten leicht, 5–10 mittel, darüber schwer),
  angewandt auf die mittlere Fahrtenzahl je Schritt.
- Dauer: 1 Minute je Fahrt plus 2 Minuten je Auftrag, auf 5 Minuten aufgerundet. Grundlage: In der
  Sicherung vom 15.12.2026 dauerte ein Auftrag mit 6 Fahrten rund 5 Minuten.

## Gespielt, Bestzeit, Rangliste

Entscheidung 17.12.2026: Die Dauer eines Laufs reicht von der Bestätigung der Aufstellung bis zum
Abschluss des letzten Szenarioauftrags. Als gespielt zählen vollständige Läufe; ein Lauf mit
übersprungenem Auftrag zählt als gespielt, bekommt aber keinen Ranglistenplatz.

Die Läufe stehen am Szenario (`runs`: Nummer, Start, Ende, Dauer, übersprungene Aufträge) und werden
mit ihm synchronisiert und gesichert. Die Szenarienseite zeigt je Szenario Anzahl gespielt und
Bestzeit; der Info-Dialog zeigt die Geschichte und alle Läufe mit Platz, Nummer, Name, Datum,
Uhrzeit und Dauer.

Abschlussseite (Entscheidung 17.12.2026): Nach dem letzten Szenarioauftrag zeigt die Auftragsseite
Abschlusstext, Dauer, Laufnummer und Ranglistenplatz dieses Laufs sowie ein Feld „Name für die
Rangliste“ (vorbelegt mit dem zuletzt eingegebenen Namen, anfangs „André“; nur auf dem Gerät
gemerkt). Der Name wird mit einem der beiden Knöpfe am Lauf gespeichert:

- „Betriebstag fortsetzen“: Das Szenario endet (Betriebstag ohne Szenario, Modus Solo, Historie
  „Szenario abgeschlossen“); der Betriebstag läuft mit der aktuellen Aufstellung weiter und bietet
  wieder normale Aufträge an.
- „Betriebstag abschließen“: beendet den Betriebstag und führt zur Betriebstagsseite; die letzte
  Aufstellung bleibt als Zustand der Anlage gespeichert.

## Filter und Sortierung

Über der Liste „Alle Szenarien“:

- Filter: Schwierigkeit, Dauer, Lok, gespielt / nicht gespielt, Herkunft (Mitgeliefert, Mit Claude
  generiert, Aus Betriebstag). Mehrere Filter gelten zusammen.
- Lok (Entscheidung 18.12.2026): Zur Wahl stehen alle Loks, die in mindestens einem Szenario
  mitfahren (nach Fahrzeug-ID). Ein Szenario passt, wenn die gewählte Lok eine seiner Loks ist; ein
  Treffer reicht.
- Dauerbereiche 0–15, 15–30, 30–45, 45–60 und ab 60 Minuten schließen beide Grenzen ein, ein
  Szenario mit 15 Minuten erscheint also unter 0–15 und unter 15–30 (Entscheidung 18.12.2026).
  Szenarien ohne geschätzte Dauer fallen bei gesetztem Dauerfilter heraus.
- Sortierung: Standard (Mitgelieferte nach Schwierigkeit und Dauer, danach die übrigen, neueste
  zuerst), Dauer, Schwierigkeit, Bestzeit, Spielhäufigkeit, Auftragsanzahl; jeweils aufsteigend oder
  absteigend. Szenarien ohne Wert (z. B. ohne Bestzeit) stehen in beiden Richtungen am Ende.
- Die Auswahl wird auf dem Gerät gemerkt (localStorage), nicht abgeglichen. „Zurücksetzen“ stellt
  alles auf Anfang. Noch nicht vorbereitete Vorlagen erscheinen nur ohne Filter.

## Generieren mit Claude

Einstellungen → Allgemein → „Claude (Szenarien generieren)“: API-Key aus der Claude Console
(platform.claude.com). Ein Claude-Abo (claude.ai) ist dafür nicht zugelassen. Der Key liegt nur im
localStorage dieses Geräts: kein Dropbox-Abgleich, nicht in Sicherungen. Ohne Key ist „Szenario
generieren“ gesperrt.

Ablauf (`src/ai/claudeScenario.ts`):

1. Auswahl: Anlage, Schwierigkeit, Dauer (kurz ≈ 15, mittel ≈ 30, lang ≈ 60 Minuten), Zahl der Loks,
   optional eine bestimmte Lok, die mitfahren muss, und optional ein Thema. Fehlt die gewählte Lok im
   Vorschlag, wird ohne Solver-Prüfung nachgefordert; ein Szenario ohne sie wird nie gespeichert.
2. Die App misst die Anlage: Fahrten für einen einzelnen Wagen zwischen je zwei Standorten
   (Fahrtentabelle, Hinweis für Claude).
3. Claude (`claude-opus-5-5`, strukturierte Ausgabe im Format der Szenariobeschreibung) schreibt
   Geschichte, Startlage und Ziele. Gesendet werden Standorte (Name, Nutzlänge, Funktion),
   einsatzbereite Fahrzeuge (Name, Länge, Bauart, Ladung), Fahrtentabelle und Wünsche.
4. Prüfung wie oben. Scheitert sie oder weicht die Schwierigkeit ab, bekommt Claude die Befunde (mit
   dem Zustand vor dem gescheiterten Schritt bzw. den Fahrten je Schritt) und korrigiert. Höchstens
   drei Anfragen; gespeichert wird das letzte geprüfte Szenario.

Jede Generierung kostet API-Guthaben; die verbrauchten Tokens nennt die Meldung nach dem Speichern.
Der Aufruf geht direkt vom Browser an `api.anthropic.com` (CSP `connect-src` ergänzt).
