/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Öffentlicher Dropbox-App-Key (PKCE, kein Geheimnis); leer = Dropbox nicht verfügbar. */
  readonly VITE_DROPBOX_APP_KEY?: string;
}
