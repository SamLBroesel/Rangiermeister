# Datenmodell
Alle Entitäten besitzen UUID, schemaVersion, updatedAt und revision; Löschungen als Tombstone für Sync. Längen ganzzahlig in mm. Bilder als Blob mit Hash und Referenz.

| Entität | Wesentliche Felder |
|---|---|
| Layout | name, nodes, edges, switches, locations, slots, scale, revision |
| Edge | ports, lengthMm, clearanceMm, geometry, allowedDirections |
| Switch | ports, routes, setting, clearance |
| Location | name, edgeIds, referenceEnd, capacityHint, imageId; closed nur im layoutSnapshot eines Betriebstags (abgewählt, im Spiel nicht vorhanden) |
| Slot | locationId, index, offsetMm, role wagon/locomotive |
| VehicleTemplate | name, kind, axles, type, cargo, imageId, nominalLengthMm |
| Vehicle | templateId, name, measuredLengthMm, coupling, sound, smoke, available |
| Trait | id, name, originalText, ruleVersion, parameters, implementationStatus |
| Session | layoutSnapshot, mode, players, activePlayer, seed, settings, stateRevision, status |
| Occupancy | vehicleId, edgeId, offsetMm, orientation, couplingGroupId |
| Order | family, sourceRevision, goal, textParams, eligibleLocoIds, solution, difficulty, status |
| Event | type, duration, preconditions, effects, status |
| History | sessionId, sequence, action, beforeRevision, afterRevision, timestamp |
| Scenario | startSnapshot, goals, rules, nextScenarioId |
| SyncMeta | entityId, remoteRevision, baseHash, dirty, deleted |

IndexedDB/Dexie stores: layouts, templates, vehicles, assets, traits, sessions, orders, history, scenarios, settings, syncMeta, layoutStates (aktueller Zustand je Anlage, ID = Anlagen-ID, abgeglichen und gesichert; seit v6). Transaktion für bestätigten Auftrag + Zustand + Historie. Aktive Partie referenziert eingefrorene Anlagen-/Fahrzeugdaten; Stammdatenänderungen nicht automatisch einspielen. Import erst validieren, Vorschau zeigen, dann transaktional übernehmen. Export versioniertes JSON plus Bilddateien (ZIP optional).
