# Betriebsbedingungen und Ereignisse
Optionales Modul, standardmäßig aus. Auslösung (seit 15.12.2026): zufällig mit einstellbarer Wahrscheinlichkeit in Prozent (Standard 25 %), wahlweise zu Beginn des Betriebstags und nach jedem erledigten Auftrag; zusätzlich lässt sich im Betriebstag jederzeit ein Ereignis von Hand ziehen. Der Wurf ist je Betriebstag und Stand fest (Neuladen würfelt nicht neu). Kein Ereignis während eines unbestätigten Auftrags. Welches Ereignis eintritt, bestimmt die Häufigkeit je Art (aus/selten/normal/häufig = Gewicht 0/1/2/4), gepflegt unter Einstellungen → Ereignisse für alle Betriebstage (lokal im Browser gespeichert). Ereignisse mit Dauer, Voraussetzungen, Effekt und Rücknahme modellieren.

| Ereignis | Vorgabe | Wirkung / Prüfung |
|---|---|---|
| Lokwechsel | selten | Eine Lok ersetzen, neue Eigenschaft nach Bonus/Malus-Schaltern ziehen, physische Umstellung bestätigen |
| Wagenwechsel | normal | Wagen durch beliebigen verfügbaren Wagen ersetzen; Länge und Platz am Standort prüfen |
| Ankunft | normal | Neuer Wagen nur auf ein Übergabegleis, zufahrtfern; höchstens 80 % der Wagenpositionen |
| Abholung | normal | Zufahrtferner Wagen eines Übergabegleises verlässt die Anlage; mindestens 4 Wagen bleiben |
| Nachtschicht | häufig | Loks mit Beleuchtung, Anlagenbeleuchtung an; App in Nachtansicht; 1–3 Aufträge |
| Lärmbelästigung (Sound) | häufig | Lok des jeweiligen Auftrags mit Sound; nur mit Soundlok im Betriebstag; 1–3 Aufträge |
| Dampfbetrieb | selten | Rauchgenerator der Lok des Auftrags; nur mit Rauchlok im Betriebstag; 1–3 Aufträge |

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
