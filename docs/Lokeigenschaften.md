# Lokeigenschaften

Originaltexte aus der ausgewählten CSV; digitale Umsetzungsvorschläge sind noch keine bestätigten Regeländerungen. Jede Aktivierung erzeugt eine neue validierte Auftragsinstanz.

## Flexible Kupplung (Positiv)
Einmal pro Auftrag darf statt des geforderten vordersten, mittleren oder hintersten Wagens ein anderer Wagen aus demselben Gleis gewählt werden.

**Digitale Umsetzung (Entwurf):** Alternativwagen wählen; Ziel neu instanziieren und prüfen.

## Disponent (Positiv)
Nachdem die Standortkarten gezogen wurden, darf eine davon einmal neu gezogen werden.
(Im Stapel liegt je Standort eine Karte pro Stellplatz; größere Gleise werden häufiger gezogen.)

**Digitale Umsetzung (Entwurf):** Ein Standortparameter neu ziehen; neu prüfen.

## Ortskenntnis (Positiv)
Einmal pro Auftrag darfst du Start- und Zielstandort tauschen.

**Digitale Umsetzung (Entwurf):** Quelle/Ziel tauschen; nur gültige neue Instanz.

## Improvisation (Positiv)
Einmal pro Partie darfst du eine Auftragskarte vollständig austauschen.

**Digitale Umsetzung (Entwurf):** Einmal pro Partie neues Angebot; Zähler.

## Zugbildner (Positiv)
Du darfst zwei Wagengruppen zu einer gemeinsamen Wagengruppe zusammenfassen, auch wenn die Aufgabe das nicht ausdrücklich verlangt.

**Digitale Umsetzung (Entwurf):** Gruppenziel erweitern, Kapazität und Lösung erneut prüfen.

## Plan B (Positiv)
Einmal pro Partie darfst du einen bereits erledigten Auftrag erneut ausführen.

**Digitale Umsetzung (Entwurf):** Erledigten Auftrag neu instanziieren, nur wenn nicht bereits erfüllt.

## Taktiker (Positiv)
Nachdem alle Standortkarten gezogen wurden, darfst du entscheiden, welcher Standort [A], [B] oder [C] zugeordnet wird.

**Digitale Umsetzung (Entwurf):** Parameterzuordnung permutieren und neu prüfen.

## Meisterdisponent (Positiv)
Ziehe für jeden benötigten Standort eine zusätzliche Standortkarte und wähle jeweils eine der beiden Karten aus.

**Digitale Umsetzung (Entwurf):** Je Parameter zwei gültige Alternativen anbieten.

## Umsetzprofi (Positiv)
Muss ein Auftrag Wagen innerhalb desselben Gleises umsortieren, darfst du die Reihenfolge der Wagen am Ende frei bestimmen.

**Digitale Umsetzung (Entwurf):** Zielreihenfolge lockern; Ziel darf nicht bereits erfüllt sein.

## Gelungene Planung (Positiv)
Ziehe zwei Auftragskarten und entscheide dich für eine. Die andere Karte kommt unter den Auftragsstapel.

**Digitale Umsetzung (Entwurf):** Zwei gültige Angebote, eines wählen.

## Schwacher Motor (Negativ)
Diese Lok darf höchstens zwei Wagen gleichzeitig bewegen.

**Digitale Umsetzung (Entwurf):** Aktionsprädikat: maximal zwei angehängte Wagen.

## Ölverlust (Negativ)
Nach jedem Auftrag muss diese Lok zunächst in den Lokschuppen fahren, bevor sie erneut eingesetzt werden darf.

**Digitale Umsetzung (Entwurf):** Nach Auftrag Rückkehr zum Lokschuppen als notwendiges Teilziel.

## Starrer Rangierer (Negativ)
Aufgaben, bei denen ein mittlerer Wagen bewegt werden muss, dürfen mit dieser Lok nicht ausgeführt werden.

**Digitale Umsetzung (Entwurf):** Auftragsfilter: kein geforderter mittlerer Wagen.

## Kurze Reichweite (Negativ)
Diese Lok darf pro Auftrag nur ein Anschlussgleis bedienen. Muss während des Auftrags ein weiteres Anschlussgleis angefahren werden, muss dafür eine andere Lok eingesetzt werden.

**Digitale Umsetzung (Entwurf):** Anschlussgleisbesuche je Lok zählen; Definition Anschlussgleis im Editor.

## Schwere Kupplung (Negativ)
Diese Lok darf keine einzelnen Wagen aufnehmen. Sie muss immer mindestens eine Wagengruppe aus zwei Wagen bewegen.

**Digitale Umsetzung (Entwurf):** Aufnahme einzelner Wagen verbieten; genaue Kupplungssemantik vor Implementierung testen.

## Rangierpause (Negativ)
Nachdem diese Lok zwei Aufträge erledigt hat, muss sie beim folgenden Auftrag aussetzen.

**Digitale Umsetzung (Entwurf):** Nach zwei erledigten Aufträgen nächsten Auftrag aussetzen, danach Reset.

## Begrenzter Kraftstoff (Negativ)
Diese Lok darf während einer Partie höchstens drei Aufträge übernehmen.

**Digitale Umsetzung (Entwurf):** Maximal drei abgeschlossene Aufträge je Partie.

## Spezialist (Negativ)
Diese Lok darf ausschließlich Aufträge übernehmen, bei denen genau ein Wagen bewegt wird.

**Digitale Umsetzung (Entwurf):** Auftragsfilter: genau ein Zielwagen; Zwischenbewegungen fachlich noch klären.
