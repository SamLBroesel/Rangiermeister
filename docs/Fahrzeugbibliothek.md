# Fahrzeugbibliothek (Änderung vom 14.12.2026)

Die Fahrzeugbibliothek ist genau die Fahrzeugdatenbank des Anwenders:
`data/vehicles/Vehicles.xlsx` mit den zugehörigen Bildern in `data/vehicles/`. Andere Fahrzeuge
und andere Fahrzeugbilder enthält die Bibliothek nicht; die früheren Vorlagen
(`data/vehicle-library.json`) und die Fahrzeuggrafiken aus `branding/locomotives` und
`branding/wagons` werden nicht mehr verwendet und nicht mehr ausgeliefert.

## Ablauf

1. Excel-Datei pflegen (Abschnitt „Loks“ und Abschnitt „Waggons“, je mit Kopfzeile). Bilder als PNG
   neben die Excel-Datei legen und in der Spalte „Bilddatei“ eintragen.
2. `npm run vehicles` liest die Excel-Datei (ohne Zusatzbibliothek) und schreibt
   `data/vehicles/vehicles.json`. Unbekannte Kupplungen, fehlende Bilddateien, ungültige Längen
   oder doppelt verwendete Bilder brechen mit Zeilenangabe ab.
3. `npm run assets` (läuft vor `dev` und `build` automatisch) erzeugt aus den Bildern
   verkleinerte WebP-Dateien unter `public/assets/vehicles/`.
4. Der Test `tests/vehicle-library.test.ts` schlägt fehl, wenn JSON und Excel auseinanderlaufen
   oder ein Bild fehlt bzw. übrig ist.

## Zuordnung der Spalten

| Excel | Fuhrpark |
| --- | --- |
| Bezeichnung, Nummer, Bahngesellschaft, Hersteller, Artikelnummer | name, number, operator, manufacturer, articleNumber |
| Bauart, Achsen | vehicleType, axles |
| Länge (mm) | measuredLengthMm (Länge über Puffer; Daten des Anwenders gelten als vermessen) |
| Kupplung | Digitalkupplung → `digital`, NEM + Kurzkupplung → `nem362`, NEM → `nem`, Märklin Bügelkupplung → `maerklinHook`, Märklin Kurzkupplung → `maerklinShort` |
| Licht, Sound, Rauch (nur Loks) | light, sound, smoke (Wagen: aus) |
| – | digitalCoupling: an, wenn die Kupplung „Digitalkupplung“ ist; im Fuhrpark danach frei schaltbar |
| Ladung | cargo („Keine“ = leer) |
| Einsatzbereit | available |
| Bilddatei | Bild `data/vehicles/<Datei>`; Vorlagen-ID = Dateiname ohne Endung in Kleinbuchstaben mit Bindestrichen |

Beim Übernehmen in den Fuhrpark wird der vollständige Datensatz kopiert und ist dort änderbar.
Die Bibliothek selbst ändert keine bestehenden Fuhrpark-Fahrzeuge.

## Bestehende Fuhrpark-Fahrzeuge

Fahrzeuge, die früher aus der alten Bibliothek übernommen wurden, zeigen auf Grafiken unter
`branding/`. Diese werden nicht mehr ausgeliefert; die Fahrzeuge erscheinen mit „Kein Bild“, bis
ihnen ein Bild zugeordnet oder sie durch Fahrzeuge aus der Bibliothek ersetzt werden.

## Bildprüfung (Alpha) beim Import

Alle 19 Bilder (Stand 14.12.2026) haben einen Alpha-Kanal und sind freigestellt (transparente
Ecken). „Gedeckter Güterwagen, Green Lantern, Laterne, 2-Achsen.png“ hatte einen weißen,
nicht transparenten Hintergrund; mit Zustimmung des Anwenders wurde er am 14.12.2026
freigestellt: Vom Rand her zusammenhängende, fast weiße Pixel (alle Kanäle ≥ 232) und weiße Inseln
unterhalb des Wagenkastens (unter dem Fahrgestell) wurden transparent, Kantenpixel teiltransparent
und vom Weiß entfärbt. Weiße Motive auf dem Wagenkasten sind unverändert. Das Original liegt in der
Git-Historie.

## Ausstattung (18.12.2026)

Reihenfolge überall: Licht, Sound, Rauch, Digitalkupplung. Lokkarten und Fuhrpark zeigen sie als
Bildicons aus `branding/icons/` (`licht.png`, `sound.png`, `rauch.png`, `kupplung.png`): farbig =
vorhanden, grau und durchgestrichen = nicht vorhanden; Tooltip und Screenreadertext „Licht: ja“.
Ob die Kupplung digital schaltbar ist, legt der eigene Schalter „Digitalkupplung“ im Lok-Editor fest.
Die Auswahl „Kupplung“ beschreibt nur noch die Bauart. Fahrzeuge, Betriebstage und Szenarien von
vorher ohne den Schalter gelten als digital schaltbar, wenn ihre Kupplungsart Digital oder Telex ist.
