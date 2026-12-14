# Märklin C-Gleis – Rangiermeister

48 Artikel aus der vereinbarten Grundbibliothek. Keine vollständige historische Produktliste.

- catalog.json: Geometrie, Ports, Fahrwege und Status
- catalog.csv: Übersicht
- index.html: offline sichtbarer Katalog
- icons/: transparente SVG-Miniaturen, automatisch aus Nenngeometrie bzw. schematisch erzeugt

Integration: Ordner nach data/track-systems/maerklin-c kopieren. Koordinaten in Modell-mm, x rechts, y unten, Winkel im Uhrzeigersinn; Portwinkel zeigen nach außen. Zum Verbinden müssen Portwinkel um 180 Grad differieren. Kurven können gedreht, aber nicht beliebig gespiegelt werden (Weichenartikel beachten).

`nominal` bedeutet mathematisch aus Nennmaßen abgeleitet, nicht vermessen. `review` bedeutet nur Katalog/Platzhalter, nicht für automatisches Einrasten oder Solver verwenden. `solverEnabled` ist eine vorläufige geometrische Freigabe, keine Garantie für physische Fahrbarkeit. Prellbock END ist ein interner, nicht verbindbarer Endpunkt. Nutzlängen, Grenzzeichen, Fahrzeugüberhang, Weichenbelegung und Konfliktzonen sind zusätzlich im Anlagenmodell zu prüfen. Kontaktgleis 24995 ist ein Zweiersatz; Eintrag beschreibt ein Einzelstück. Übergangsgleise benötigen Fremdsystemanschlüsse.

Quellen: [Märklin Gleisplanbuch](https://static.maerklin.de/damcontent/df/bc/dfbce9e4e5a0878f563bead482e39d4d1675430400.pdf), [Märklin Systemübersicht](https://static.maerklin.de/damcontent/1a/3f/1a3fca07133f5d35e3367a7ae8042ed31537193800.pdf), [Weichenübersicht](https://modellbau-schoenwitz.de/Gleise/Gleisarten/Weichen-und-Kreuzungen/Maerklin-C-Gleis-Weichen-Kreuzungen-Spur-H0). 24740 und 24720 insbesondere vor Verwendung anhand Herstellerzeichnung prüfen.

## Version 1.1

Koordinatensystem unverändert (Y nach unten). `derived` bezeichnet neue mathematische Modelle, nicht vermessene Geometrie. `solverEnabled` bleibt maßgeblich; 24630 ist vorläufig freigegeben, unter Voraussetzung exklusiver Fahrwege. Kreuzungen bleiben bis zur Prüfung der Baulängen und Konfliktlogik gesperrt. Bogenweichen 24671/72 sind Hypothesen; 24771/72 und DKW enthalten Forschungsdaten, keine vollständigen Fahrwege. SVGs mit abgeleiteter Geometrie wurden neu erzeugt; andere bleiben schematisch. Keine erneute externe Quellenprüfung in dieser Version; Grundlage ist die vorangegangene Recherche.


## Version 1.2
Sieben GLP-Pruefgruppen und 33 Rohdatensaetze archiviert. DKW 24624: nominale Anschluss- und Fahrwegdefinition hinzugefuegt, nicht solverfreigegeben. SVGs der sieben Artikel aus vorhandenen Mittellinien erzeugt. Die GLP-Anker sind nicht als Anschlusskoordinaten bestaetigt; insbesondere die Bogenweichen bleiben offen. Keine neue Solverfreigabe. Die Timesaver-Datei dient als weitere Referenz, eine vollstaendige Transformation wurde nicht durchgefuehrt.

## Version 1.3 – 14.12.2026

DKW 24624: alle sechs praktischen Prüfpunkte durch den Anwender bestätigt. `renderingVerified` und `routingVerified` sind true; `geometryVerified`, `solverTested` und `solverEnabled` bleiben false. Das bisherige nominale Geometriemodell bleibt unverändert. Die vier vorhandenen Fahrwegdefinitionen wurden gegen die bestätigten Anschlusskombinationen geprüft (kein Solver-Test). Die übrigen Artikel behalten ihre bisherigen Freigaben. Neue getrennte Statusfelder sind bei fehlender dokumentierter Prüfung false; dies hebt bisherige vorläufige Freigaben nicht auf. Prüfprotokoll: validation/24624-practical-validation.json.

## Version 1.4 – 14.12.2026

DKW 24624 vollständig freigegeben (`geometryVerified`, `solverTested`, `solverEnabled` = true; `renderingVerified` und `routingVerified` bleiben true).

- Praktische Verifizierung durch den Anwender an der realen Anlage am 14.12.2026: Kreuzungsstellung A ↔ D und B ↔ C, Abzweigstellung A ↔ C und B ↔ D, nicht zur Stellung gehörende Fahrwege gesperrt, alle vier Fahrwege bidirektional, grafische Darstellung. Protokoll: validation/24624-practical-validation.json.
- Numerische Anschlussgeometrie automatisiert gegen zwei GLP-Referenzen geprüft (Starrkörper-Einpassung der vier Anschlüsse in geprüfte Nachbargleise, 12 Messwerte, 3 Freiheitsgrade, Toleranz 1 mm / 0,5°): Prüfgruppe Gleisgeometrie.glp (Datensätze 28–32) 0,23 mm / 0,37°, Timesaver (G01) 0,37 mm / 0,37°. Rest durch GLP-Rundung (24° statt 24,3°).
- GLP nummeriert die DKW-Anschlüsse B, C, A, D; ihr GLP-Anker ist zwischen den Dateien nicht stimmig und wird nicht als Lage verwendet.
- Automatisierte Tests aller Fahrwege, Schaltstellungen, Netz- und Solverfahrten: tests/dkw-24624.test.ts im Rangiermeister-Projekt.
- Das Geometriemodell selbst ist unverändert (`geometryStatus` bleibt `derived`: aus Nennmaßen abgeleitet, nicht vermessen, aber jetzt gegen Referenzdaten bestätigt).

