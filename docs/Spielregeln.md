# Spielregeln
## Vorbereitung
Erst die Anlage wählen, dann die Aufstellung (Details: docs/Aufstellung.md). Jede Anlage hat genau einen bekannten Zustand; ein neuer Betriebstag beginnt immer damit. Er kann geändert oder ergänzt werden, muss aber nicht.

- Schwierigkeitsgrad = Zahl der Wagen, von 1 bis 80 % der Wagenpositionen auf den gewählten Standorten (Schieberegler, Zufallsknopf). Positionen je Standort: Nutzlänge ÷ Positionslänge ((längstes + zweitlängstes verfügbares Fahrzeug) ÷ 2). Loks: Standard 3 (eigener Regler).
- Standorte und verfügbare Fahrzeuge lassen sich für die Aufstellung abwählen (ausgegraut).
- Von Hand darf jedes Fahrzeug auf jede Position, jedes Fahrzeug steht nur einmal. „Zufällig ergänzen“ füllt bis zum Schwierigkeitsgrad auf, beachtet „Loks erlaubt“/„Wagen erlaubt“ und nimmt nie etwas weg.
- Eigenschaften werden erst beim Start verlost: Jede aufgestellte Lok erhält mit der eingestellten Wahrscheinlichkeit (Standard 25 %) eine eigene aus den eingeschalteten Gruppen Bonus (positiv) und Malus (negativ); keine Eigenschaft kommt doppelt vor. Sind beide aus, fahren die Loks ohne Eigenschaft. Regeln: docs/Lokeigenschaften.md.
- Die Zahl der Auftragsangebote (1–5, Standard 3) und die angebotenen Schwierigkeiten (leicht, mittel, schwer; mindestens eine, Standard alle) werden beim Aufstellen festgelegt und gilt für den ganzen Betriebstag. Neue Angebote gibt es nur nach einem erledigten, abgebrochenen oder verworfenen Auftrag; Neuladen zieht keine neuen.
- Aufstellung erst nach Bestätigung verbindlich. Jeder bestätigte Zustand des Betriebstags (auch das Spielende) wird zum Zustand der Anlage.

Eingesperrte Lok: Am Ende eines Auftrags steht keine Lok so, dass zwischen ihr und jeder Zufahrt ihres Gleises Wagen stehen (auch nicht am Prellbock). Andere Loks dazwischen zählen nicht. Eine Lok, vor der im Gleis nur andere Loks stehen, gilt als frei und kann jeden Auftrag übernehmen; die anderen Loks machen dafür Platz, das gehört nicht zum Auftrag. Steht ein Wagen dazwischen, ist sie nicht frei. Zwischendurch dürfen Fahrzeuge auch auf Rangierpositionen stehen: weichenfreie Gleise ohne Standort, in die mindestens der kürzeste Wagen passt. Sie gehören nicht zur Aufstellung, sind nie Auftragsziel und lassen sich beim Zwischenstand erfassen; am Ende eines Auftrags stehen alle Fahrzeuge in Standorten. Zum Wenden darf eine Rangierfahrt in jedes Gleis fahren, in das der ganze Verband zusätzlich hineinpasst, auch wenn dort schon etwas steht und unabhängig von „nur Loks“ oder „Wagen erlaubt“; wo nicht abgestellt werden darf, fährt danach genau derselbe Verband wieder heraus. Zufälliges Aufstellen sperrt keine Lok ein; von Hand eingesperrte Loks nennt die Aufstellung als Hinweis.

Gleise nur für Loks: Dort werden nie Wagen abgestellt, weder als Auftragsziel noch zwischendurch in einer Musterlösung. Mit Wagen hineinfahren, um zu wenden, ist erlaubt, soweit der Verband hineinpasst; danach fährt er vollständig wieder hinaus.

Benennung: Fahrzeuge werden in Texten und Karten nur mit ihrem Namen genannt; die Nummer steht in den Fahrzeugdaten.

Standortkarten: Je Standort liegen so viele Karten im Stapel wie er Stellplätze hat (Nutzlänge ÷ Positionslänge des Betriebstags). Gleise mit mehr Plätzen werden dadurch häufiger gezogen. Die App zieht so, wenn eine Lokeigenschaft eine Standortkarte neu oder zusätzlich ziehen lässt (Nr. 02, 08).

Frachttyp ist im Grundspiel irrelevant; nur spezielle Aufträge nutzen ihn.

## Betrieb
Ein Auftrag beschreibt Quelle, Ziel, konkrete Wagen oder relative Positionen und Zielreihenfolge. Vorderster = der Zufahrt nächste Wagen, hinterster = der entfernteste; bei zwei mittleren Positionen muss der Auftrag die konkrete Position benennen. Für beidseitige Gleise wird eine Bezugsseite definiert. Auf der Angebotsseite werden Auftrag und Lok gemeinsam gewählt: Wer zuerst einen Auftrag wählt, sieht die dafür ungeeigneten Loks ausgegraut, und umgekehrt. Übernommen wird erst, wenn beides gewählt ist. Wird eine Lokeigenschaft eingesetzt (Plan B, Gelungene Planung), ist diese Lok fest gewählt. Eigenschaften beachten. Zwischenbewegungen frei, soweit physisch und nach Eigenschaften zulässig. Keine allgemeine Schritt- oder Kupplungsgrenze. Nicht am Auftrag beteiligte Wagen dürfen vorübergehend bewegt werden; ihre geforderte Endlage ergibt sich aus dem Auftrag.

Auftrag erst nach physischer Ausführung bestätigen. Abweichungen manuell erfassen; App prüft Zielzustand, nicht die reale Anlage per Sensor. Bei nicht erfassten Zwischenschritten ist Bestätigung eine Selbstauskunft. Abbruch führt zur Zustandserfassung, nicht zur automatischen Rücksetzung der realen Anlage.

## Modi
Solo: ein Spieler. Abwechselnd: ein gemeinsamer Anlagenzustand, Spielerwechsel nach bestätigtem Auftrag (Entwurf). Kooperativ: gemeinsame Aufträge, gemeinsame Fahrzeugauswahl. Frei: keine Pflichtaufträge, Zustand manuell pflegen. Szenario: definierte Startlage und Ziele. Kampagne: Folge von Szenarien mit expliziter Übernahme des Endzustands. Keine Punkte oder Ranglisten im Grundspiel.

## Ende
Jederzeit, nach konfigurierter Zahl abgeschlossener Aufträge oder nach Dauer; laufenden Auftrag abschließen oder abbrechen und Istzustand erfassen. Historie enthält Aufträge, Fahrzeuge und Ereignisse, keine Leistungswertung.
