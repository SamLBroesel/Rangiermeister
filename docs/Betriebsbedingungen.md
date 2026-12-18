# Betriebsbedingungen und Ereignisse
Optionales Modul, standardmäßig aus. Auslösung (seit 15.12.2026): zufällig mit einstellbarer Wahrscheinlichkeit in Prozent (Standard 25 %), wahlweise zu Beginn des Betriebstags und nach jedem erledigten Auftrag; zusätzlich lässt sich im Betriebstag jederzeit ein Ereignis von Hand ziehen. Der Wurf ist je Betriebstag und Stand fest (Neuladen würfelt nicht neu). Kein Ereignis während eines unbestätigten Auftrags. Welches Ereignis eintritt, bestimmt die Häufigkeit je Art (aus/selten/normal/häufig = Gewicht 0/1/2/4), gepflegt unter Einstellungen → Ereignisse für alle Betriebstage (dort auch der Basiswert der Wahrscheinlichkeit, getrennt von dem der Lokeigenschaften; die Einstellungen haben die Tabs Lokeigenschaften, Ereignisse, Allgemein) (lokal im Browser gespeichert). Ereignisse mit Dauer, Voraussetzungen, Effekt und Rücknahme modellieren.

Ein- und Ausschalten (18.12.2026): Ereignisse gibt es nur in Betriebstagen, bei denen beim Aufstellen unter „Optionen“ der Schalter „Betriebsbedingungen und Ereignisse“ eingeschaltet ist (Gruppe „Lokeigenschaften und Ereignisse“, hinter den Schaltern für Bonus- und Malus-Eigenschaften); ohne Auslösezeitpunkt gibt es keine Ereignisse (das Ziehen von Hand entfiel am 18.12.2026); Basiswert und Häufigkeiten in den Einstellungen allein genügen nicht (Hinweis dort). Die Wahl (an/aus, zu Beginn, nach jedem Auftrag) wird auf dem Gerät für den nächsten Betriebstag gemerkt. Der Kopf der Betriebstagsseite zeigt „Ereignisse N %“ bzw. „Ereignisse aus“.

Anzeige (18.12.2026): Ein vorgeschlagenes Ereignis erscheint als Fenster auf der Betriebstags- und der Auftragsseite: Art als Stempel, kurze Erklärung, konkrete Wirkung, dazu „Bedingung annehmen“ (bzw. „Real umgesetzt – bestätigen“ / „Übernehmen“), „Überspringen“ und „Später“. „Später“ schließt nur das Fenster; das Ereignis bleibt offen, und neue Aufträge gibt es erst nach der Entscheidung. Offene und aktive Ereignisse stehen als Tafel im Rahmen der Lokkarten (Messingrahmen mit Nieten, Papier; Art, Wirkung, Dauer als Stempel): auf der Betriebstagsseite unter „Loks und Eigenschaften“ (nur wenn eines offen oder aktiv ist; dort annehmen, überspringen oder vorzeitig beenden), auf Auftragsauswahl und laufendem Auftrag über den Karten. Ruhende oder gesperrte Eigenschaften und Einsatzgrenzen tragen einen Stempel auf der Lokkarte, auf der Betriebstags- wie auf der Auftragsseite.

| Ereignis | Vorgabe | Wirkung / Prüfung |
|---|---|---|
| Lokwechsel | selten | Eine Lok ersetzen, neue Eigenschaft nach Bonus/Malus-Schaltern ziehen, physische Umstellung bestätigen |
| Wagenwechsel | normal | Wagen durch beliebigen verfügbaren Wagen ersetzen; Länge und Platz am Standort prüfen |
| Ankunft | normal | Neuer Wagen nur auf ein Übergabegleis, zufahrtfern; höchstens 80 % der Wagenpositionen |
| Abholung | normal | Zufahrtferner Wagen eines Übergabegleises verlässt die Anlage; mindestens 4 Wagen bleiben |
| Nachtschicht | häufig | Loks mit Beleuchtung, Anlagenbeleuchtung an; App in Nachtansicht; 1–3 Aufträge |
| Lärmbelästigung (Sound) | häufig | Lok des jeweiligen Auftrags mit Sound; nur mit Soundlok im Betriebstag; 1–3 Aufträge |
| Dampfbetrieb | selten | Rauchgenerator der Lok des Auftrags; nur mit Rauchlok im Betriebstag; 1–3 Aufträge |
| Generalüberholung | selten | Alle Lok-Eigenschaften neu zugelost (wie Aufstellung); neue Revision |
| Nachtruhe | normal | Sound der nächsten Lok aus; nicht während Lärmbelästigung; nächster Auftrag |
| Warnsignal | normal | Vor jeder Abfahrt Signalhorn/Dampfpfeife; nur mit Soundlok; 1–3 Aufträge |
| Schleichfahrt | normal | Nächster Auftrag nur im Schritttempo (Rangiergang) |
| Handarbeit | normal | Nächster Auftrag ohne digitale Entkupplung; nur mit fernbedienbarer Kupplung |
| Lokschaden | selten | Letzte Lok fährt in den Lokschuppen (Zustand bestätigen), fällt 1–3 Aufträge aus |
| Inspektion | normal | Letzte Lok fährt vor dem nächsten Auftrag in den Lokschuppen (Zustand bestätigen) und fährt ihn |
| Betriebsstörung | normal | Nächster Auftrag mit einer anderen Lok als der letzten |
| Überhitzung | normal | Letzte Lok setzt einen Auftrag aus |
| Einzelgänger | normal | Nächster Auftrag: Wagen nur einzeln bewegen (Fahrregel im Solver) |
| Ordnung muss sein | normal | Nächster Auftrag: alle Wagen am Zielstandort danach gekuppelt (Hinweis) |
| Frisch gewartet | normal | Negative Eigenschaften aller Loks ruhen für den nächsten Auftrag |
| Lokführerwechsel | normal | Nächster Auftrag mit der anderen Hand am Fahrregler (Hinweis) |
| Oldtimer-Treffen | normal | Nächster Auftrag mit der ältesten verfügbaren Lok (Baujahr im Fuhrpark) |
| Modernisierung | normal | Nächster Auftrag mit der modernsten verfügbaren Lok (Baujahr im Fuhrpark) |

Vorbildbetrieb entfiel am 16.12.2026 (ergab keinen Sinn); alte Historien zeigen ihn weiterhin an.

Keine automatische Hardwaresteuerung. Effekte, die Fahrzeuge oder Regeln ändern, invalidieren alte Lösungen. Atmosphärische Effekte benötigen keine technische Überwachung. Nicht anwendbare Ereignisse überspringen, ohne den Spieler zu bestrafen.

## Durchsprache der Ereignisse (ab 15.12.2026)

Entscheidungen des Anwenders; umgesetzt am 16.12.2026.

**Häufigkeit:** je Ereignisart eine Stufe: aus, selten, normal, häufig, Gewichte 0 / 1 / 2 / 4
(bestätigt). Die Stufen werden unter Einstellungen gepflegt, nicht je Betriebstag; die Vorgaben
sind die hier festgelegten. Erst entscheidet die Wahrscheinlichkeit, ob ein Ereignis
eintritt, dann die Gewichte, welches; nicht anwendbare Arten fallen heraus.

### 1. Lokwechsel
- Es darf jede Lok treffen (auch mit wertvoller oder schon eingesetzter Eigenschaft).
- Die neue Eigenschaft beachtet die Schalter Bonus/Malus der Aufstellung und die eingestellte
  Wahrscheinlichkeit „Loks mit Eigenschaft“; keine doppelt.
- Text: „Lokwechsel: BR 362 im „Lokschuppen“ wird durch BR 80 ersetzt; neue Eigenschaft „…“.
  Erst bestätigen, wenn die Lok real getauscht ist.“
- Häufigkeit: selten.

### 2. Wagenwechsel
- Häufigkeit: normal.
- Es darf jeden Wagen treffen; Ersatz ist ein beliebiger einsatzbereiter Wagen aus dem Fuhrpark,
  der am selben Standort Platz hat.
- Text: „Wagenwechsel: Kesselwagen Aral im „Oberen Tanklager“ wird durch Kesselwagen Shell
  ersetzt. Erst bestätigen, wenn der Wagen real getauscht ist.“

### 3. Ankunft
- Häufigkeit: normal.
- Neue Standortoption „Übergabegleis“ im Anlageneditor (bei den Optionen für Loks und Wagen).
  Ankünfte kommen nur auf Übergabegleisen an; ohne Übergabegleis entfällt das Ereignis.
- Der Wagen kommt an das zufahrtferne Ende (von Hand kein Problem).
- Obergrenze: höchstens 80 % der Wagenpositionen der gewählten Standorte (wie in der Aufstellung).
- Text: „Ankunft: Der Wagen Niederbordwagen kommt auf „<Name des Übergabegleises>“ an das
  zufahrtferne Ende. Erst bestätigen, wenn der Wagen real aufgestellt ist.“ Bei mehreren
  Übergabegleisen steht jeweils der Name des gewählten.

### 4. Abholung
- Häufigkeit: normal.
- Nur Wagen auf einem Übergabegleis werden abgeholt, und zwar jeweils der zufahrtferne Wagen
  dieses Gleises. Steht auf keinem Übergabegleis ein Wagen, entfällt das Ereignis.
- Untergrenze: mindestens 4 Wagen bleiben auf der Anlage.
- Text: „Abholung: Der Wagen Niederbordwagen wird von „<Name des Übergabegleises>“ abgeholt.
  Erst bestätigen, wenn der Wagen real von der Anlage genommen ist.“

### 5. Nachtschicht
- Häufigkeit: häufig.
- Dauer (gilt für alle Bedingungen: Nachtschicht, Sound, Dampf): je Ereignis
  zufällig 1–3 Aufträge; die gemeinsame Einstellung „gilt für N Aufträge“ entfällt.
- Die App wechselt für die Dauer automatisch in die dunkle Ansicht („Nacht“) und danach zurück.
- Kann immer gezogen werden (Loks sind beleuchtet, die Anlage hat Straßenlampen u. Ä.).
- Text: „Nachtschicht: Alle Loks fahren nun mit Beleuchtung, auch die Anlagenbeleuchtung wird
  eingeschaltet.“

### 6. Soundbetrieb („Lärmbelästigung“)
- Häufigkeit: häufig.
- Gilt nur für die Lok, die gerade benutzt wird (die Lok des jeweiligen Auftrags). Hat sie keinen
  Sound, ist das so; es wird nicht eigens darauf geachtet. Voraussetzung bleibt, dass im
  Betriebstag mindestens eine Soundlok ist.
- Text: „Lärmbelästigung: Der Lok-Sound wird eingeschaltet.“

### 7. Dampfbetrieb
- Häufigkeit: selten.
- Gilt nur für die Lok des jeweiligen Auftrags; Voraussetzung: mindestens eine Lok mit Rauch im
  Betriebstag.
- Text: „Dampfbetrieb: Der Rauchgenerator der Lok wird eingeschaltet.“ (ohne Zusatzhinweis)

### 8. Vorbildbetrieb
- Entfällt vorerst (ergab keinen Sinn).

## Erweiterung vom 16.12.2026

15 weitere Ereignisse nach Vorgabe des Anwenders; Rückfragen geklärt am 16.12.2026.

**„Aktuelle Lok“:**
- Nachtruhe: die nächste Lok, also die Lok des nächsten Auftrags.
- Lokschaden, Inspektion, Überhitzung, Betriebsstörung: die Lok des zuletzt erledigten Auftrags.
  Zu Beginn des Betriebstags gibt es sie nicht; diese Ereignisse fallen dann heraus.
- Frisch gewartet: alle Loks.

**Lokschuppenfahrten** (Lokschaden, Inspektion):
- Lokschuppen ist, was im Anlageneditor beim Standort unter „Erlaubt auf diesem Gleis / Funktion“
  als „Lokschuppen“ angehakt ist (wieder da seit 18.12.2026; der Name des Standorts zählt nicht).
  Dieselbe Markierung nutzt die Lokeigenschaft Ölverlust. Die Optionen stehen dort untereinander.
- Die Lok fährt real in einen Lokschuppen des Betriebstags. Erst danach wird bestätigt.
- Der Zustand übernimmt die Lok am zufahrtnahen Ende des Lokschuppens. Das ergibt eine neue
  Revision, und alte Lösungen werden ungültig.
- Vorausgesetzt sind ein Lokschuppen mit Platz und dass die Lok ihn allein erreicht. Das prüft
  der Solver mit kleinem Budget.
- Lokschaden: Die übrigen Loks des Betriebstags übernehmen; es kommt keine Lok aus dem Fuhrpark
  hinzu. Die Lok fällt 1–3 Aufträge aus. Steht sie schon im Lokschuppen, entfällt die Fahrt.
- Inspektion: Den nächsten Auftrag fährt genau diese Lok. Steht sie schon im Lokschuppen, fällt
  das Ereignis heraus.

**Wirkung auf die Angebote** (Generator, nur bestätigte und geltende Ereignisse):
- Ausgesetzte Loks (Lokschaden, Überhitzung, Betriebsstörung) und bei Lokvorgaben (Inspektion,
  Oldtimer-Treffen, Modernisierung) alle übrigen Loks werden nicht gerechnet. In den Angeboten
  stehen sie mit Grund unter den ungeeigneten Loks.
- Ein Lokereignis, nach dem keine Lok mehr fahren dürfte, wird nicht gezogen.
- Einzelgänger: Fahrregel „höchstens ein Wagen je Fahrt“, mit der Regel der Lokeigenschaft
  kombiniert. Die Musterlösung hält sie ein, die unabhängige Prüfung kontrolliert sie.
- Frisch gewartet: Loks mit negativer Eigenschaft werden ohne Eigenschaft gerechnet.
  Voraussetzung ist mindestens eine Lok mit negativer Eigenschaft.
- Generalüberholung: neue Zuteilung wie bei der Aufstellung, mit eingeschalteten Gruppen,
  Häufigkeiten und Wahrscheinlichkeit. Sie wird mit „Übernehmen“ bestätigt, weil an der Anlage
  nichts umzubauen ist.

**Baujahr** (Oldtimer-Treffen, Modernisierung):
- Neues Feld „Baujahr (Vorbild)“ je Lok im Fuhrpark.
- Gewertet werden die verfügbaren Loks des Betriebstags mit bekanntem Baujahr. Es braucht
  mindestens zwei verschiedene Jahre.
- Bei Gleichstand dürfen alle Loks mit diesem Jahr fahren.
- Läuft ein Betriebstag schon, gilt das Baujahr aus dem Fuhrpark.

**Weitere Festlegungen:**
- Dauer: Was „den nächsten Auftrag“ betrifft, gilt genau einen Auftrag. Das Warnsignal gilt wie
  die übrigen Bedingungen 1–3 Aufträge.
- Hinweise ohne Prüfung im Modell: Nachtruhe, Warnsignal, Schleichfahrt, Handarbeit, Ordnung
  muss sein, Lokführerwechsel. Kupplungszustände bildet das Modell nicht ab.
- Warnsignal setzt eine Soundlok im Betriebstag voraus, Handarbeit ein Fahrzeug mit
  digital schaltbarer Kupplung (Schalter „Digitalkupplung“ im Fahrzeugeditor, seit 18.12.2026
  unabhängig von der Kupplungsart; ältere Daten ohne Schalter: Kupplungsart Digital oder Telex).
- Eine Bedingung, die bereits gilt, wird nicht erneut gezogen. Nachtruhe und Lärmbelästigung
  schließen sich gegenseitig aus.
- Vorgaben zur Häufigkeit: Generalüberholung und Lokschaden selten, alle übrigen normal;
  anpassbar unter Einstellungen.
