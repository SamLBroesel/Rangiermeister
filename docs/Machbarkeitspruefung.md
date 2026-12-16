# Machbarkeitsprüfung und Solver
## Physisches Modell
Gleisgraph mit Knoten (Ende, Weiche, Übergang) und Kanten mit nutzbarer Länge in mm, zulässigen Fahrwegen und Richtung. Weichen besitzen explizite erlaubte Portpaare, Stellung und Freihaltebereich. Gleisbelegung enthält geordnete Fahrzeugintervalle, Orientierung und Kupplungsgruppen. Loklänge zählt mit; Grenzzeichen und Sicherheitsabstand reduzieren nutzbare Länge. Entkupplung nur an erlaubten Stellen bzw. nach konfigurierter manueller Möglichkeit. Keine Teleportation, kein Durchfahren belegter Abschnitte, kein Drehen von Fahrzeugen ohne geeignete Topologie.

## Aktionen
Weiche stellen (nur frei), Lok/gekoppelte Gruppe entlang zulässigem Pfad fahren (alle Zwischenintervalle frei), kuppeln (benachbart, kompatibel), entkuppeln (zulässig), Lok wechseln (erreichbar und verfügbar). Positionen auf diskrete relevante Haltepunkte abstrahieren; Vollständigkeit gilt nur für das modellierte Raster und dessen erlaubte Aktionen. Modellierungsgrenzen anzeigen. Lokeigenschaften als zusätzliche Aktions- und Auftragsprädikate, nicht als Text allein.

## Suche
A* oder BFS für kleine Zustandsräume, deterministische Nachfolger, kanonischer Hash inkl. Weichen, Reihenfolge, Orientierung, Kupplung, Lok und Eigenschaftszähler. Heuristik z. B. Anzahl falsch platzierter Zielwagen; nur bei nachgewiesener Zulässigkeit Optimalität behaupten. Web Worker, Abbruch, Zeit-/Speicherbudget (Startwert 3 s je Kandidat, konfigurierbar), keine UI-Blockade. Ergebnis SOLVED / UNSOLVABLE (nur erschöpfte vollständige Suche) / UNKNOWN (Budget oder Modellgrenze). UNKNOWN niemals als lösbar anbieten. Umsetzung und Messung (Makrofahrten, Schätzwert mit Wagen im Weg, Budgetverteilung; Vorher/Nachher-Tabellen): docs/Phase3-Rangiermodell.md, Abschnitte „Solver“ und „Messung der Suche“.

## Unabhängige Prüfung
Replay jeder Aktion ab Originalsnapshot, Vorbedingungen und Kollisionsfreiheit prüfen, Endprädikat verifizieren. Ergebnis mit Revision und Regelversion speichern. Bei Änderung invalidieren. Ein Nachweis ist eine Lösung im digitalen Modell, keine Garantie gegen reale Entgleisung, Messfehler oder Kupplungsprobleme.

## Schnittstelle (Entwurf)
```ts
type SolveResult = { status: 'SOLVED'; actions: Action[]; cost: number } | { status: 'UNSOLVABLE' | 'UNKNOWN'; reason: string };
interface Solver { solve(snapshot: Snapshot, goal: Goal, budget: Budget): Promise<SolveResult> }
```

## Testfälle
Volles Ziel; zu lange Lok; vierachsiger Wagen über Grenzzeichen; blockierte Weiche; mittlerer Wagen; Tausch ohne Puffer; notwendiger Lokwechsel; schwere Kupplung; unzulässige Entkupplungsstelle; Suchtimeout; veraltete Revision. Für kleine Graphen Solver gegen erschöpfende Referenzsuche vergleichen.
