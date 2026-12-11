# Gleisplan-Import (GLP) – Timesaver

Stand: Phase 1. Umsetzung: `src/domain/track/glpImport.ts`, Tests: `tests/track-import.test.ts`.

## Quelle

`data/example-layouts/timesaver/layout-glp-import.json` (54 Gleise, Verbindungen und offene Enden
aus dem GLP-Projekt, mit `pieces.csv` abgeglichen). Die Datei wird nur gelesen; die Beispielanlage
wird bei jedem Start daraus erzeugt und ist schreibgeschützt. Bearbeitet wird nur eine Kopie.

## Ermittelte Koordinatenkonvention

Die Konvention wurde nicht angenommen, sondern aus den 50 geometrisch prüfbaren Verbindungen
bestimmt: Jede Verbindung muss nach der Umrechnung im Katalogmodell zusammenfallen.

| Punkt | Ergebnis |
| --- | --- |
| Lage | `estimatedAnchorMm` ist **nicht** Anschluss A, sondern liegt quer zur Fahrtrichtung versetzt an der Oberkante des Gleisumrisses. Anschluss A = Anker + R(Drehung) · (0, Versatz). |
| Versatz | 10,97 mm für alle Gleise, 53,04 mm für die linke Weiche 24611 (Abzweig reicht nach oben). |
| Drehung | GLP zählt gegen den Uhrzeigersinn, intern im Uhrzeigersinn (y nach unten): interne Drehung = −GLP-Winkel. |
| Anschlüsse | Quellport *n* = *n*-ter Katalog-Anschluss. |
| Prellböcke | G32, G50, G51, G52 sind umgekehrt nummeriert: laut `openEnds` liegt ihr offenes Ende auf Quellport 0 (Katalog: A ist der Gleisanschluss). Sie werden um 180° gedreht eingesetzt, ihre Portliste wird gespiegelt. |

Ergebnis: alle 50 Verbindungen unter 1 mm (größte Abweichung 0,99 mm) und höchstens 0,5°. Der Rest
erklärt sich dadurch, dass GLP mit 24° und der Katalog mit 24,3° rechnet. Die Toleranz des Editors
liegt bei 2 mm und 1°.

## Doppelkreuzungsweiche G01 (24624)

Der Katalog enthält für 24624 keine Anschlussgeometrie (Status „review“). Die Anschlüsse von G01
werden ausschließlich aus den Nachbargleisen abgeleitet: Gerade A–B mit 188,3 mm und eine
Diagonale mit etwa 24,3°. Die symmetrische Forschungshypothese im Katalog passt **nicht** dazu.

Folge: G01 ist als Hypothese gekennzeichnet (rot gestrichelt), seine Verbindungen zählen nicht zu
den geprüften, und die Prüfung meldet einen Fehler. Weder die Beispielanlage noch eine Kopie kann
freigegeben werden, solange die Geometrie der 24624 nicht nachgemessen und im Katalog bestätigt
ist. Das setzt „Noch nicht verifizierte Gleisgeometrien dürfen nicht ungeprüft für den
Rangieralgorithmus freigegeben werden“ um.

## Annahme: Lage auf der Grundfläche

Der GLP-Ursprung ist nicht die Ecke der Grundplatte. Der Gleisplan (1888 × 522 mm) wird deshalb auf
der Grundfläche 1940 × 600 mm zentriert. Das ist eine Darstellungsannahme ohne Einfluss auf
Verbindungen und Längen. Die tatsächliche Lage auf der realen Platte ist unbestätigt.

## Nicht übernommen

Standorte, Kapazitäten, Lokstellplätze und Freihaltebereiche stehen nicht in der Quelle. In der
Kopie legt der Benutzer sie im Editor fest. Es werden keine Annahmen über die reale Anlage ergänzt.
