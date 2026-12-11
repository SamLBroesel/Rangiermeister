/** Schlüssel für Browser-Speicher der Dropbox-Anbindung (getrennt von den Spieldaten). */
export const storageKeys = {
  /** Refresh-Token und Konto-ID (localStorage). */
  dropboxAuth: 'rangiermeister.dropbox.auth',
} as const;

export const sessionKeys = {
  /** PKCE-Verifier und State während der Anmeldung (sessionStorage). */
  dropboxPending: 'rangiermeister.dropbox.pending',
  /** Rückgabe von Dropbox (Code/State), bis die App sie verarbeitet. */
  dropboxRedirect: 'rangiermeister.dropbox.redirect',
  /** Seite, auf die nach der Anmeldung zurückgekehrt wird. */
  dropboxReturn: 'rangiermeister.dropbox.return',
} as const;
