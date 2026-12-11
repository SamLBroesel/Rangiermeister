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
