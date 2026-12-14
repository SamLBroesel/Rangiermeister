# Phase 0 – Design-Dummy: Entscheidungen und Befunde

Stand: 11.12.2026 · Status: **zur Abnahme vorgelegt** · Code: `prototype/` (Anleitung in `prototype/README.md`)

Phase 0 ist ein interaktiver Wegwerf-Prototyp. Er dient der Beurteilung von Branding, Bedienkonzept und
Navigation und wird nicht als Produktcode weiterverwendet (docs/Entwicklungsphasen.md). Der Ordner `src/`
bleibt bis zur Freigabe unberührt.

## Umgesetzte Ansichten

Start · Neuer Betriebstag (Assistent: Anlage, Modus & Regeln, Fahrzeuge, Aufstellung, Bestätigung) ·
Betriebstag fortsetzen (Übersicht, Loks mit Eigenschaften, Gleisbelegung, Ereignisse, Historie, Beenden) ·
Auftragsübersicht (Angebote, Schwierigkeitsfilter, Anzahl) · Aktiver Rangierauftrag (Ausgangslage/Sollzustand,
Lokauswahl, schrittweise Musterlösung, Beginnen, Zwischenstand, Bestätigen, Abbrechen) · Anlagenverwaltung
(Beispielanlagen, Kopie, Stückliste, Gleisbibliothek) · Gleisplaneditor · Lokomotiven · Güterwagen ·
Standorte · Lokeigenschaften · Ereignisse & Betriebsbedingungen · Spielmodi · Einstellungen · „Mehr“
(mobile Gesamtübersicht).

Navigation: Seitenleiste ab 1024 px, darunter untere Leiste mit fünf Bereichen. Der aktive Auftrag ist über
einen Hinweis in der Kopfzeile von jeder Ansicht aus erreichbar.

## Technische Entscheidungen

| Thema | Entscheidung | Begründung |
|---|---|---|
| Ort | `prototype/` als eigenes Vite-Projekt | Phase 0 ist kein Produktcode; Muster wie Seedly (`prototype/` neben `app/`) |
| Stack | React 19, TypeScript strict, Vite 8, vite-plugin-pwa 2 | Versionen wie GymTrack (React-Schwesterprojekt); keine erfundenen Versionspins |
| Routing | Hash-Routing ohne Bibliothek | GitHub Pages ohne Rewrites; wie GymTrack/Seedly |
| Zustand | `useReducer` im Arbeitsspeicher | Phase 0 ohne DB; nur der Anzeigemodus wird in `localStorage` gemerkt |
| Daten | Direkter Import aus `data/` und `docs/` (JSON, CSV, Markdown) | Keine redundanten Datenbestände; Fachdokumente bleiben Quelle (Lokeigenschaften, Ereignisse, Spielmodi) |
| Farben | Nur `branding/colors.css`; Abstufungen per `color-mix()` | Keine fest codierten Farben; Test prüft, dass die Styles keine Hex-Werte enthalten |
| Schriften | Barlow Condensed und Inter lokal per `@fontsource` (OFL), Georgia als Systemschrift | Branding.md; selbst gehostet, keine Fremdquellen (CSP) |
| Grafiken | Build-Skript erzeugt WebP-Ableitungen (verkleinert, transparente Ränder beschnitten) in `public/assets/` (gitignored) | Originale ca. 60 MB → 2,4 MB; offline vorab cachebar; `branding/` bleibt unverändert |
| Funktionsicons | SVG aus `branding/icons` per CSS-Maske in `currentColor` | Kein `innerHTML`, Einfärbung über Tokens |
| PWA | Workbox-Precache der App-Shell inkl. Grafiken, Update nur nach Zustimmung | Offline nach Erstladen getestet; Muster aus GymTrack/Seedly |
| Sicherheit | CSP als `<meta>` im Build, nur Dropbox-API als externe Verbindung, keine Zugangsdaten | `.env.local` (Dropbox-Key) per `.gitignore` ausgeschlossen |
| Gleisplan | Reine Geometriefunktionen (`src/trackplan/geometry.ts`) getrennt vom SVG-Canvas | Trennung von Darstellung und Daten; testbar |

## Verwendete Branding-Ressourcen

`colors.css` (alle Farben), `app-icons/*` (Favicon, Manifest, Kopfzeile), `logos/wordmark.png` (Seitenleiste),
`logos/titelmotiv.png` (Startseite), `icons/*.svg` (Funktionsicons), `icons/lok|wagen|standort|eigenschaft|
ereignis|plakette.png` (Kacheln, Embleme), `icons/leicht|mittel|schwer.png` (Schwierigkeitsplaketten),
`backgrounds/pergament.png` (Textur hell), `backgrounds/gleis-overlay.png` (Textur dunkel),
`backgrounds/kartenrueckseite.png` (Leerzustände), alle `locomotives/`, `wagons/` und `locations/`.
Nicht verwendet: `legacy/` (laut Branding Rohmaterial), `mockups/` (Referenz).

## Befunde

### Grafiken (Alpha-Prüfung)

- `locomotives/g6.png` und `wagons/bp-kessel.png` enthalten ein **eingebranntes Schachbrettmuster** statt
  Transparenz (Eckpixel deckend; deckt sich mit `alpha: false` im Asset-Manifest). Sie werden unverändert gezeigt
  und mit „Grafik prüfen“ markiert. Eine korrigierte Freistellung ist nötig.
- Alle übrigen PNGs haben transparente Ecken. Fahrzeug- und Logografiken haben große Leerflächen (bis 80 %),
  daher der automatische Beschnitt der Web-Ableitungen.
- Mehrere Grafiken zeigen Logos realer Betreiber (DB, BP, GATX, VTG, RailAdventure). Vor einer öffentlichen
  Veröffentlichung ist das rechtlich zu prüfen (Branding.md).
- Die Schwierigkeitsplaketten zeigen Sterne. Sie werden als Einstufung genutzt, nicht als Punktwertung.

### Timesaver-Geometrie (vorläufige Darstellung)

Die Darstellung platziert jedes Stück mit `estimatedAnchorMm` und dem GLP-Winkel sowie der Katalog-Nenngeometrie,
ohne Korrektur. Aus den Daten abgeleitete Konvention, **nicht verifiziert**:
Anker = Katalogport A, Quellport n = n-ter Katalogport, GLP-Winkel gegen den Uhrzeigersinn.

Ergebnis bei 2 mm Toleranz: **39 von 54 Anschlüssen stimmig, 11 abweichend, 4 unbekannt** (DKW 24624 ohne
freigegebene Ports; gestrichelt nach der Forschungshypothese des Katalogs). Abweichungen:

| Verbindung | Abstand | Vermutete Ursache |
|---|---|---|
| G04–G26, G07–G16, G11–G12, G17–G18 | ca. 4,5 mm | GLP-Winkel 24° gegenüber 24,3° im Katalog |
| G10–G11, G12–G13 | 21,5 mm | Anker/Ausrichtung der um 180° gedrehten Weiche G11 |
| G03–G25, G03–G04 | 41,5 / 63,7 mm | Ankerkonvention der Weiche G03 (Winkel −204°) |
| G06–G19, G19–G40, G19–G21 | 42–63,5 mm | Ankerkonvention der Weiche G19 (Winkel −180°) |

Außerdem ragen einige Gleise über die Grundfläche 1940 × 600 mm hinaus (Ursprung oder Faktor 2,5 prüfen).
Die Importdaten wurden nicht verändert und keine Verbindungen ergänzt (per Test abgesichert).

## Bekannte Einschränkungen

- Keine Speicherung: Nach dem Neuladen beginnt die Demo wieder mit den Beispieldaten.
- Aufstellung und Auftragsangebote sind Zufallssimulationen ohne Längen-, Topologie- oder Machbarkeitsprüfung.
  Angeboten werden nur Einzeltransport und Wagentausch; Musterlösungen sind beispielhafte Texte.
- Spielrunden laufen auf der **fiktiven Demoanlage** (`data/example-layout.json`), weil für den Timesaver
  Standorte, Kapazitäten und Lokstellplätze fehlen.
- Editor: Auswahl, Zoom/Pan (Maus, Rad, zwei Finger), Inspector, Listenansicht und probeweise Standortmarkierung
  mit Rückgängig/Wiederholen. Einfügen, Verschieben und Einrasten von Gleisen folgen in Phase 1.
- Lokeigenschaften werden angezeigt, aber nicht ausgewertet; die „nicht zulässig“-Hinweise sind zufällig.
- Export und Import sind nur als Bedienelemente dargestellt. Dropbox ist seit der Einrichtung echt angebunden
  (Anmeldung und Verbindungsprüfung, siehe docs/Dropbox.md); Spieldaten werden noch nicht abgeglichen.
- `npm audit` meldet vier moderate Hinweise in Build-Abhängigkeiten von vite-plugin-pwa (workbox-build,
  minimatch). Sie betreffen nur die Build-Zeit, nicht die ausgelieferte App; GymTrack hat denselben Stand.

## Offene Fragen

1. **Phase „Einrichtung“:** CLAUDE.md sieht vor Phase 0 die Einrichtung vor (Grundgerüst, GitHub-Pipelines wie
   ReDo, Dropbox-Verbindung). Der Auftrag lautete „ausschließlich Phase 0“. Wann soll die Einrichtung erfolgen?
   Soll der Dummy dabei per GitHub Pages veröffentlicht werden? – *Nachtrag 11.12.2026: auf Wunsch nachgeholt (GitHub-Workflows, Dropbox-Verbindung).*
2. **Vorlage-Projekt:** ReDo nutzt Preact mit eigenem Service Worker, GymTrack und Seedly nutzen React mit
   vite-plugin-pwa. Für Phase 1 ist React verbindlich. Ist GymTrack/Seedly als technische Vorlage richtig und
   ReDo nur für Pipeline und Dropbox-Sync? – *Erledigt: React mit vite-plugin-pwa (Phase 1), ReDo als Vorlage
   für Pipeline und Dropbox.*
3. **Timesaver:** Welche Gleise sind welche Standorte, wie viele Wagen fassen sie und wo stehen die Loks?
   Soll der Timesaver die Standardanlage für Spielrunden werden oder die fiktive Demoanlage bleiben? –
   *Erledigt (14.12.2026): Die Beispielanlage bleibt unverändert; der Anwender hat in seiner Kopie die
   Standorte selbst angelegt.*
4. **Grafiken:** Werden für G6 und BP-Kesselwagen neu freigestellte Grafiken nachgeliefert? – *Erledigt
   (14.12.2026): Fahrzeugbilder kommen nur noch aus der Fahrzeugdatenbank (docs/Fahrzeugbibliothek.md).*
5. **Fahrzeugdaten:** Die Namen, Nummern und Ausstattung im Dummy sind Beispiele. Gibt es eine Liste des echten
   Fuhrparks mit gemessenen Längen? – *Erledigt (14.12.2026): data/vehicles/Vehicles.xlsx.*
6. **Schwierigkeitsplaketten:** Sind Sterne als reine Einstufung gewünscht, oder sollen sie wegen „keine Punkte“
   entfallen? – *Erledigt: Schwierigkeit als Einstufung leicht/mittel/schwer, ohne Punktwertung.*
