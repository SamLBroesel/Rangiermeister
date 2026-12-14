# Rangiermeister – Anforderungen
Version 1.0 · Entwicklungsgrundlage · Deutsch

## Ziel und Abgrenzung
Digitaler Begleiter einer realen Modellbahn. Keine virtuelle Fahrsteuerung, keine Digitalzentralen-Anbindung, keine verpflichtende KI, kein Backend. Der Benutzer fährt und kuppelt physisch; die App verwaltet den bestätigten Zustand und erzeugt lösbare Aufträge. Grundspiel ohne Punkte, Schritt-, Kupplungs- oder Zeitdruck. Eine optionale Sitzungsdauer ist eine Spielendebedingung, keine Bewertung.

## Verbindliche Anforderungen
| ID | Anforderung | Abnahme |
|---|---|---|
| A01 | Mehrere Anlagen mit grafischem Gleisplaneditor, Weichen, Gleislängen, Standorten und Lokpositionen | Anlage erstellen, speichern, erneut öffnen; Topologie validieren |
| A02 | Bibliothek und eigener Fuhrpark, Bilder, Achsen, Länge, Ladung, Kupplung, Sound, Rauch | Fahrzeug hinzufügen, bearbeiten, deaktivieren; Bestand bleibt offline erhalten |
| A03 | Spielaufbau aus dem bekannten Anlagenzustand, von Hand oder zufällig ergänzt; Eigenschaften beim Start | Schwierigkeitsgrad 1 bis 80 % der Wagenpositionen, Standard 3 Loks, je 1 Eigenschaft (Bonus/Malus wählbar); keine Überbelegung (geändert 14.12.2026, docs/Aufstellung.md) |
| A04 | Dynamische Aufträge mit internem Lösungsnachweis | Jede angebotene Aufgabe hat eine durch unabhängigen Validator geprüfte Aktionsfolge |
| A05 | Transport, Tausch, Sortieren, Sammeln, Verteilen, Räumen, Zugbildung, konkrete Fahrzeuge, Typ/Ladung, mehrteilige und verkettete Betriebsaufträge | Jede Familie besitzt positive und negative Tests |
| A06 | Konfigurierbare Anzahl angebotener Aufträge und automatische Schwierigkeit mit Filter | Nur gültige Alternativen; bei Auswahl andere Angebote verwerfen |
| A07 | Bestätigung des Auftrags, optionale Zwischenzustände, manuelle Korrektur | Neustart erhält bestätigten Zustand; Korrektur invalidiert alte Lösungen |
| A08 | Solo, abwechselnd, kooperativ, freier Betrieb, Szenarien/Kampagnen | Alle Modi ohne Online-Zwang nutzbar |
| A09 | Ereignisse und Betriebsbedingungen optional | Lok-/Wagenwechsel, Zu-/Abgänge, Licht, Sound, Rauch; nur verfügbare Funktionen |
| A10 | Spielende frei, nach Auftragszahl oder Dauer | Konfigurierbar; laufenden Auftrag abschließen oder ausdrücklich abbrechen |
| A11 | Local-first, Dropbox optional, Import/Export | Ohne Anmeldung vollständig spielbar; Konflikte ohne stillen Datenverlust |
| A12 | Deutsch, hell/dunkel, responsive und tastaturbedienbar | Smartphone, Tablet, Desktop; keine Information ausschließlich über Farbe |
| A13 | Installierbare PWA auf GitHub Pages | Offline nach erstem erfolgreichen Laden; Updates ohne Verlust aktiver Partie |
| A14 | Musterlösung optional aufdeckbar, standardmäßig verborgen | Schrittweise Hilfe; kein Einfluss auf Wertung (keine Punkte) |

## Bedienablauf
Startseite → Anlage wählen → Aufstellung (Optionen, Fahrzeuge, Aufstellplan, Spielregeln) → starten (Eigenschaften werden verlost) → real aufstellen und bestätigen → Auftrag auswählen → Lok auswählen → physisch rangieren → Ergebnis bestätigen → Zustand aktualisieren → nächster Auftrag oder Ende.

## Prioritäten
Phase 0 ist ausschließlich Design-Dummy. Die Kernanforderungen A01–A07, A11–A14 bilden die Basis; weitere Modi und Ereignisse werden danach umgesetzt. Keine Aufgabe ohne validierten Nachweis freigeben, auch nicht im MVP.

## Offene fachliche Entscheidungen
Reale Gleislängen, Weichentopologie, Lokstellplätze, Fahrzeuglängen und Entkupplungsmöglichkeiten der eigenen Anlage fehlen als verifizierte Daten. Beispielanlage ist ausdrücklich fiktiv. Verhältnis 2-/4-Achser, Ereignisrhythmus, genaue Schwierigkeitsschwellen und Kampagnenregeln sind konfigurierbare Entwurfswerte. Dropbox-App-ID und bestehendes Sync-Protokoll müssen aus den Schwesterprojekten übernommen bzw. bestätigt werden.
