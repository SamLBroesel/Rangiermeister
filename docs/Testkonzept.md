# Testkonzept
Vitest für reine Domäne, Solver und Generator; React Testing Library für UI; Playwright für E2E (Vorschläge). Testdaten versionieren.

- Property-Tests: keine doppelten Fahrzeug-IDs, keine Überlappung, keine Überlänge, deterministischer Seed, jede ausgegebene Lösung replay-validiert.
- Aufbau: W10 Grenzen 1/10, 0 als 10, zu wenig Wagen, unpassende Längen, Lokpositionen separat.
- Solver: kleine Graphen gegen BFS-Referenz, Weichenblockade, Kupplung, Puffer, Timeout UNKNOWN, Revision invalidiert.
- Eigenschaften: jede der 18 Regeln einzeln, Verbrauch und Reset, Konflikte, keine geeignete Lok.
- Spiel: Bestätigung atomar, Abbruch mit Istzustand, Reload, mehrere Angebote, alle Spielmodi und Endbedingungen.
- Sync: offline editieren, konkurrierende Änderungen, Löschung, Tokenablauf, Netzwerkabbruch, Manifestkonflikt, keine stillen Verluste.
- UI: mobile/desktop, beide Themes, Tastatur, Fokus, Kontrast, Bildfallback.
- PWA: Pages-Unterpfad, Offline nach Erstladen, Update während Partie, Export/Import und Migration.

Abnahme auf realer Anlage: gemessene Längen und Weichenfreiräume erfassen; mindestens je fünf leichte/mittlere/schwere Aufträge physisch nachspielen. Fehler in Modell oder Solver dokumentieren; keine Freigabe bei falsch als lösbar angebotenen Aufgaben.
