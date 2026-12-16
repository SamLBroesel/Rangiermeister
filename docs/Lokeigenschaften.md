# Lokeigenschaften

Originaltexte aus der ausgewählten CSV (unten, unverändert) und die mit dem Anwender entschiedenen Regeln (oben). Gültige Texte stehen in data/traits.json im Feld `text`. Jede Aktivierung erzeugt eine neue validierte Auftragsinstanz.

## Häufigkeit je Eigenschaft (16.12.2026)

Unter Einstellungen → Lokeigenschaften lässt sich jede Eigenschaft einzeln auf aus, selten,
normal oder häufig stellen (Gewichte 0 / 1 / 2 / 4, wie bei den Ereignissen; Vorgabe für alle:
normal). Die Einstellung gilt für alle Betriebstage und wird lokal im Browser gemerkt.

- Ob eine Lok überhaupt eine Eigenschaft erhält, bestimmt weiterhin „Loks mit Eigenschaft“ in der
  Aufstellung; die Schalter Bonus/Malus dort gelten weiter.
- Welche Eigenschaft sie erhält, wird gewichtet ohne Zurücklegen gezogen (keine doppelt).
- Ausgeschaltete Eigenschaften werden nie gezogen, weder beim Start noch beim Lokwechsel.

## Entscheidungen des Anwenders (Durchgang 15.12.2026, umgesetzt am 15.12.2026)

**Allgemein**
- Positive Eigenschaften werden über einen kleinen Knopf an der Lok neben dem Bonus-Schild
  eingesetzt, auch noch während des Rangierens (dann ab dem zuletzt erfassten Zwischenstand, die
  App weist darauf hin). Jede Variante wird neu gelöst und geprüft; ungeprüfte Aufträge entstehen
  nie.
- Wer eine Lokeigenschaft einsetzt, muss diese Lok für den Auftrag nehmen (Lokwahl danach fest).
- Positive Eigenschaften sind immer freiwillig: Eine Lok ist auch einsetzbar, wenn ihre Fähigkeit
  beim Auftrag nicht nutzbar ist. Nur negative Eigenschaften können eine Lok für einen Auftrag
  ausschließen.

**01 Flexible Kupplung** – neuer Text: „Einmal pro Auftrag darf statt des geforderten Wagens ein
anderer Wagen aus demselben Gleis gewählt werden.“
- Gilt für alle Aufträge mit genannten Wagen. Knopf = neu losen: Die App zieht zufällig einen
  anderen Wagen aus dem Gleis, in dem der geforderte Wagen steht. Einmal pro Auftrag.
- Vorschlag (noch nicht widersprochen): Bei mehreren genannten Wagen wird zuerst gewählt, welcher
  ersetzt wird. Gezogen wird nur unter Wagen, die nicht schon im Auftrag stehen und mit denen der
  Auftrag lösbar und nicht erfüllt ist; sonst Hinweis, Einsatz bleibt. „Bauart sammeln“ und
  „Freiräumen“: nicht anwendbar.

**02 Disponent** – neuer Text: „Nachdem die Standorte des Auftrags klar sind, darf einer davon
zufällig gegen einen anderen ersetzt werden.“
- Knopf wie bei 01; bei mehreren Standorten zuerst wählen, welcher. Gezogen wird nur unter den
  anderen (nicht abgewählten) Standorten, gewichtet nach Stellplätzen. Unlösbare Ziehungen werden
  still verworfen und weitergezogen. Einmal pro Auftrag.

**03 Ortskenntnis** – neuer Text: „Einmal pro Auftrag dürfen Start- und Zielstandort getauscht
werden.“
- Nur Einzel- und Gruppentransport. Knopf an der Lok, einmal pro Auftrag.
- Wagen im neuen Start (bisheriges Ziel) nach derselben Lage im Gleis wie vorher (z. B. zweiter
  von vorn); gibt es diese Stelle nicht, die nächstgelegene vorhandene.

**04 Improvisation** – neuer Text: „Einmal pro Betriebstag darf ein Auftrag vollständig gegen einen
anderen ausgetauscht werden.“
- Knopf an der Lok, auch während des Rangierens (ab dem zuletzt erfassten Stand). Gelost wird ein
  komplett neuer Auftrag beliebiger Schwierigkeit (nicht dasselbe Ziel), der mit dieser Lok lösbar
  ist; die Lok steht danach fest. Einmal pro Betriebstag (jede Lok hat eine eigene Eigenschaft, doppelte
  Eigenschaften kommen nicht vor).

**05 Zugbildner** – zunächst zurückgestellt, dann wieder aufgenommen und aktiviert (Text: „Bei der
Zugbildung darf die Reihenfolge der Wagen frei bestimmt werden.“, Gegenstück zu 09).
- Nur „Zugbildung“. Knopf an der Lok, einmal pro Auftrag; das Ziel wird gelockert: Die genannten
  Wagen stehen ab der Zufahrt vorn, Reihenfolge beliebig.

**06 Plan B** – neuer Text: „Einmal pro Betriebstag darf ein bereits erledigter Auftrag erneut
ausgeführt werden.“
- Erneut ausführen = dieselbe Aufgabe wie die Karte: gleiche Auftragsart und gleiche Standorte, die
  Wagen werden wie bei einem neuen Auftrag aus dem aktuellen Zustand bestimmt (gleiche Lage im
  Gleis); nur lösbare, nicht erfüllte Instanzen.
- Auswahl aus allen erledigten Aufträgen des Betriebstags. Knopf an der Lok, sichtbar auch auf der
  Angebotsseite (dort neu: Lokleiste mit Schildern); der gewählte Auftrag wird mit dieser Lok
  übernommen.

**07 Taktiker** – neuer Text: „Nachdem die Standorte des Auftrags klar sind, darf frei entschieden
werden, welcher Standort welche Rolle im Auftrag übernimmt.“
- Alle Aufträge mit mindestens zwei Standorten und Richtung (Einzel, Gruppe, Sammeln); bei zwei
  Standorten bewusst gleichwertig zu Ortskenntnis. Tausch, Umsortieren, Freiräumen, Bauart
  sammeln, Zugbildung: nicht anwendbar.
- Knopf an der Lok; die App zeigt alle lösbaren Zuordnungen als Liste (Start → Ziel mit
  Standortbildern) zur Wahl. Wagen nach gleicher Lage im Gleis wie bei 03. Einmal pro Auftrag.

**08 Meisterdisponent** – neuer Text: „Einmal pro Betriebstag darf für jeden Standort aus zwei
Alternativen ausgewählt werden.“
- Einmal pro Betriebstag (statt bisher pro Auftrag). Knopf an der Lok; je Standort des Auftrags wird ein
  weiterer, nicht im Auftrag vorkommender Standort gezogen (gewichtet nach Stellplätzen). Ist er in
  keiner Kombination lösbar, wird still weitergezogen; gibt es keinen, Hinweis, Einsatz bleibt.
- Auswahl je Standort über zwei Kacheln (Bild, Name: ursprünglich und gezogen); unlösbare
  Kombinationen ausgegraut. Wagen nach gleicher Lage im Gleis wie bei 03.
- Alle Aufträge mit festen Standorten (auch Umsortieren, Freiräumen; bei Zugbildung und Bauart
  sammeln nur das Ziel).

**09 Umsetzprofi** – neuer Text: „Muss ein Auftrag Wagen innerhalb desselben Gleises
umsortieren, darf die Reihenfolge der Wagen am Ende frei bestimmt werden.“
- Nur „Reihenfolge umkehren“. Das Ziel wird gelockert: Jede Reihenfolge der genannten Wagen im
  Gleis, die sich von der Ausgangsreihenfolge unterscheidet, gilt als erfüllt (Entscheidung erst
  beim Rangieren). Knopf an der Lok, einmal pro Auftrag.

**10 Gelungene Planung** – neuer Text: „Einmal pro Betriebstag dürfen alle Auftragsangebote verworfen
und neu gezogen werden.“
- Knopf an der Lok (Angebotsseite); gezogen werden nur Angebote, die mit dieser Lok lösbar sind,
  eines davon wird mit ihr übernommen.
- Dafür allgemein: Der Knopf „Neue Angebote“ entfällt (neue Angebote nur nach erledigtem oder
  verworfenem Auftrag). Die Zahl der Angebote wird beim Aufstellen in den Spielregeln festgelegt
  und ist während des Betriebstags fest.

**Grundsatz negative Eigenschaften:** Sie sollen Aufträge möglichst nur aufwendiger machen, nicht
unmöglich. Eine Lok wird erst dann als ungeeignet ausgewiesen, wenn der Auftrag mit ihr im
Modell nachweislich nicht lösbar ist; Lösungen mit mehr Fahrten sind ausdrücklich erwünscht.

**11 Schwacher Motor** – Text bleibt: „Diese Lok darf höchstens zwei Wagen gleichzeitig bewegen.“
- Gezählt werden alle Wagen, die bei einer Fahrt rollen (geschoben und gezogen zusammen);
  bloßes Ankuppeln ohne Bewegen zählt nicht.
- Braucht die kürzeste Lösung drei Wagen auf einmal, muss die Lok trotzdem angeboten werden,
  wenn es mit mehr Fahrten geht. Bisher bekam jede Lok dasselbe Teilbudget; die schwache Lok
  lief dadurch eher ins Zeitbudget und galt als ungeeignet. Umsetzung: Loks mit
  Fahrtbeschränkung, deren Ergebnis UNKNOWN ist, bekommen einen zweiten Lauf mit größerem
  Budget. Technische Gründe wie „Zeitbudget erschöpft“ erscheinen nirgends in der Oberfläche;
  die Lok gilt dann schlicht als für diesen Auftrag nicht geeignet. Test: Auftrag, dessen
  kürzeste Lösung drei Wagen zieht, wird mit der schwachen Lok in mehr Fahrten gelöst und
  angeboten.

**12 Ölverlust** – Text bleibt: „Nach jedem Auftrag muss diese Lok zunächst in den Lokschuppen
fahren, bevor sie erneut eingesetzt werden darf.“
- Die Schuppenfahrt gehört zum Auftrag (Zusatzziel); er ist erst erledigt, wenn die Lok in einem
  Lokschuppen steht. Wie bisher.
- Steht die Lok schon im Schuppen, reicht es, dass sie am Ende wieder dort steht.
- Ohne markierten Lokschuppen bleibt die Eigenschaft ziehbar und ist wirkungslos.

**13 Starrer Rangierer** – neuer Text: „Diese Lok darf eine Wagengruppe nicht in der Mitte
trennen: Sie nimmt immer nur den äußersten Wagen oder die ganze Gruppe auf.“
- Fahrregel statt Auftragsfilter: Beim Aufnehmen genau ein Wagen oder die ganze stehende Gruppe;
  beim Abstellen entsprechend ein Wagen oder alle. Ein mittlerer Wagen wird Wagen für Wagen
  freigeräumt (mehr Fahrten, aber fast immer lösbar).

**14 Kurze Reichweite** – neuer Text: „Stammen die Wagen eines Auftrags aus mehr als einem Gleis,
darf diese Lok nicht eingesetzt werden.“
- Gelockert: Nicht mehr markierte Anschlussgleise zählen, sondern Quellgleise. Jeder Standort
  gilt als Gleis. Kommen die geforderten Wagen zu Beginn aus mehr als einem Standort, ist die Lok
  für den Auftrag ungeeignet (bewusst ausschließend, ein Lokwechsel im Auftrag ist nicht
  vorgesehen).
- Hilfsfahrten zählen nicht: Wagen, die nur im Weg stehen, und Zwischenparken sind erlaubt.
- Bei Aufträgen nach Bauart (Wagen nicht namentlich festgelegt) darf die Lok die geforderten
  Wagen nur aus einem einzigen Standort holen; geht das nicht, ist sie ungeeignet.
- Die Markierung „Anschlussgleis“ wird für diese Eigenschaft nicht mehr gebraucht.

**15 Schwere Kupplung** – neuer Text: „Diese Lok darf keine einzelnen Wagen aufnehmen. Sie muss
immer mindestens eine Wagengruppe aus zwei Wagen bewegen. Dafür dürfen beliebige weitere Wagen
als Begleitwagen mitgenommen und abgestellt werden.“
- Fahrregel wie bisher: keine Fahrt mit genau einem Wagen (geschoben und gezogen zusammen);
  Fahrten ohne Wagen (z. B. Umfahren) sind erlaubt.
- Begleitwagen dürfen am Ende frei irgendwo stehen; „keine Wagen auf Lokgleisen“ gilt weiter.
- Ist kein zweiter Wagen erreichbar, ist die Lok für den Auftrag ungeeignet (seltener Fall).
- Timesaver geprüft: Umfahrgleise S1 421 mm und S3 391 mm Nutzlänge; zwei Wagen des Fuhrparks
  (höchstens 299 mm) passen auf beide.

**16 Rangierpause** – Text bleibt: „Nachdem diese Lok zwei Aufträge erledigt hat, muss sie beim
folgenden Auftrag aussetzen.“
- Zählung wie bisher: zwei beliebige eigene erledigte Aufträge (nicht zwingend hintereinander),
  dann Pause.
- Die Pause endet nur mit einem erledigten Auftrag einer anderen Lok; verworfene Aufträge zählen
  nicht. Danach beginnt die Zählung neu.
- Ist keine andere Lok im Spiel oder sind alle anderen gesperrt, entfällt die Pause (kein
  Festhängen).

**17 Begrenzter Kraftstoff** – neuer Text: „Diese Lok darf während eines Betriebstags höchstens drei
Aufträge übernehmen.“
- Gezählt werden nur erledigte Aufträge; abgebrochene verbrauchen nichts. Ein per Improvisation
  getauschter Auftrag zählt einmal (bei Erledigung), eine Wiederholung per Plan B zählt wie ein
  eigener Auftrag.
- Ist wirklich keine andere Lok mehr einsetzbar, darf die Lok trotzdem weiterfahren; bei der
  Lokwahl steht dann eine Warnung. Ein Beenden des Betriebstags wird nicht erzwungen.

**18 Spezialist** – neuer Text: „Diese Lok darf ausschließlich Aufträge übernehmen, bei denen
genau ein Wagen ans Ziel gebracht werden muss.“
- Auftragsfilter bleibt (bewusst ausschließend): Einzeltransport, Bauart sammeln mit Anzahl 1,
  Freiräumen eines Gleises mit nur einem Wagen. Nicht: Gruppentransport, Zugbildung, Reihenfolge
  umkehren, Freiräumen mit mehreren Wagen.
- Die bisherige Fahrregel „nur dieser Wagen bewegt sich“ entfällt: Hilfsfahrten mit anderen
  Wagen (beiseite stellen) sind erlaubt.

**19 Rangiergang** (neu, negativ) – Text: „Diese Lok darf immer nur einen Wagen auf einmal
bewegen.“
- Fahrregel: höchstens ein Wagen je Fahrt (strengere Schwester von 11, Gegenstück zu 15); Fahrten
  ohne Wagen erlaubt. Zweiter Rechenlauf wie bei 11.

**Zulosen:** Nicht mehr jede Lok bekommt eine Eigenschaft. In der Aufstellung (Optionen,
Lokeigenschaften) steht ein Regler „Loks mit Eigenschaft“ in Prozent, Standard 25 %. Jede Lok
erhält mit dieser Wahrscheinlichkeit eine Eigenschaft (keine doppelt).

**Auftragsangebote:** Die Zahl wird in der Aufstellung festgelegt (1–5, Standard 3); der Knopf
„Neue Angebote“ entfällt, die Angebote sind je Zustand fest (auch nach Neuladen).

**Begriff:** In allen neuen Eigenschaftstexten heißt es „Betriebstag“ statt „Partie“ (auch in
data/traits.json bei der Umsetzung; die Originaltexte unten bleiben unverändert).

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
