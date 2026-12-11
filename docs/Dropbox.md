# Dropbox-Verbindung

Stand: 11.12.2026 · Phase „Einrichtung“: Anmeldung und Verbindungsprüfung. Der Abgleich der Spieldaten
(Sync-Protokoll, Konfliktbehandlung) ist in docs/Phase7-Abgleich-Sicherung.md beschrieben.

## Umfang

- Anmeldung per OAuth 2 Authorization Code mit PKCE, ohne Client-Secret (`prototype/src/dropbox/`,
  übernommen aus ReDo bzw. Seedly).
- Zugriff nur auf den App-Ordner der Dropbox-App.
- Einstellungen → Dropbox: „Mit Dropbox verbinden“, „Verbindung prüfen“, „Abmelden“.
- „Verbindung prüfen“ liest Kontoname und App-Ordner, schreibt die Datei `verbindungstest.json` in den
  App-Ordner und liest sie zurück. Andere Dateien werden nicht verändert.
- Ohne App-Key im Build ist Dropbox als „nicht eingerichtet“ gekennzeichnet; alles andere funktioniert.

## Tokens

- Das Refresh-Token liegt im `localStorage` (`rangiermeister.dropbox.auth`), das kurzlebige
  Access-Token nur im Arbeitsspeicher. Der Browser ist kein sicherer Geheimnisspeicher; das ist bei einer
  serverlosen PWA nicht anders lösbar (wie ReDo und Seedly).
- Tokens erscheinen nicht in Export, Logs oder Service-Worker-Cache (API-Aufrufe sind POST-Anfragen und
  werden nicht gecacht).
- Abmelden widerruft das Token bei Dropbox und löscht es lokal. Lokale Daten bleiben erhalten.
- Wird der Zugriff in Dropbox entfernt, trennt die App beim nächsten Token-Abruf und fordert zur neuen
  Anmeldung auf.

## Einrichtung (einmalig)

1. Unter <https://www.dropbox.com/developers/apps> eine App anlegen: „Scoped access“, „App folder“,
   Name z. B. „Rangiermeister“.
2. Unter „Permissions“ `files.metadata.read`, `files.content.read` und `files.content.write` aktivieren
   und speichern (`account_info.read` ist immer aktiv).
3. Unter „Settings → OAuth 2 → Redirect URIs“ eintragen:
   - `https://samlbroesel.github.io/Rangiermeister/` (GitHub Pages),
   - `http://localhost:5173/` (Entwicklung, `npm run dev`),
   - optional `http://localhost:4173/` (`npm run preview`).
     Die in der App angezeigte „Rücksprungadresse dieser Installation“ muss exakt eingetragen sein.
4. Den App-Key als Repository-Variable `DROPBOX_APP_KEY` hinterlegen (Reiter „Variables“ auf Repository-Ebene, nicht im Environment `github-pages`; ein Secret oder der Name `VITE_DROPBOX_APP_KEY` werden ebenfalls akzeptiert) (GitHub → Settings → Secrets and
   variables → Actions → Variables). Der Workflow setzt ihn beim Build als `VITE_DROPBOX_APP_KEY` ein.
   Lokal: `.env.local` im Projektstamm mit `VITE_DROPBOX_APP_KEY=…` (gitignored).
5. Solange die Dropbox-App im Entwicklungsstatus ist, können bis zu 500 Konten sie nutzen.

Der App-Key ist öffentlich (er steht im ausgelieferten JavaScript) und kein Geheimnis. Ein App-Secret
wird nicht benötigt und darf nirgends hinterlegt werden.
