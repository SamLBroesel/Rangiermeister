# Auftragsgenerator
## Vertrag
Eingabe: unveränderlicher Anlagenzustand mit Revision, Topologie, Fahrzeugdaten, aktive Eigenschaften, Modus, Filter, Zufallsseed. Ausgabe: Auftrag mit ID, Vorbedingungen, Zielprädikat, Textparametern, erlaubten Loks, Schwierigkeit, validierter Musterlösung, Ausgangsrevision und Generatorversion. Text wird erst aus strukturierten Daten erzeugt.

## Familien
Einzeltransport (vorn/hinten/Mitte/konkret), Gruppentransport (zusammenhängend), Einzel- und Gruppentausch, Reihenfolge umkehren/umsortieren, Sammeln aus mehreren Quellen, Verteilen, Freiräumen, Zugbildung, Typ-/Ladungsfilter, mehrteilige Ziele, verkettete Ziele und vorbildorientierte Zustellung/Abholung. Historische CSVs sind Text- und Ideenbibliothek, keine ausführbaren Regeln. Jede Vorlage erhält eigene strukturierte Vorbedingungen und Zieldefinition.

## Pipeline
1. Snapshot validieren, aktive Loks und Fähigkeiten bestimmen.
2. Kandidaten aus aktuellen Wagen und Standorten instanziieren; keine leeren oder identischen Quellen/Ziele, sofern nicht Sortierung.
3. Zielprädikate prüfen: reale Länge, Wagenidentität, Reihenfolge, unveränderte Nebenbedingungen, Ziel nicht bereits erfüllt.
4. Solver suchen lassen; nur SOLVED mit unabhängig replay-validierter Lösung akzeptieren.
5. Schwierigkeit aus Lösung und Suchmerkmalen bestimmen, Filter anwenden, Dubletten vermeiden.
6. N Angebote erzeugen; bei zu wenigen transparent weniger anzeigen. Bei keinem Ergebnis Zustand/Filter ändern oder freien Betrieb anbieten.

## Lösungsorientierte Alternative
Aus dem Startzustand eine Folge legaler Aktionen erzeugen, Endzustand in ein sinnvolles Zielprädikat übersetzen, erneut unabhängig prüfen. Nicht jede zufällige Bewegung ergibt einen interessanten Auftrag. Bei verketteten Aufträgen muss die gesamte Kette erreichbar sein; Revision nach jedem Teilziel neu validieren.

## Schwierigkeit (Entwurf)
Leicht: bis 4 elementare Rangieraktionen, Mittel: 5–10, Schwer: darüber; zusätzlich Zwischenabstellungen, Lokwechsel, Zielreihenfolge und Engpässe berücksichtigen. Schwellen anhand Testspielen kalibrieren. Gefundene Lösung ist nicht automatisch optimal; nur bei nachgewiesener Optimalität so bezeichnen. Keine Schrittbegrenzung für Spieler.

## Reproduzierbarkeit
Seed, Generatorversion und Ausgangsrevision speichern. Zufallsgenerator injizieren. Gleiche Eingabe/Version/Seed ergibt gleiche Kandidatenreihenfolge. Bei manueller Änderung, Ereignis oder Eigenschaftsaktivierung alle betroffenen Angebote neu validieren.
