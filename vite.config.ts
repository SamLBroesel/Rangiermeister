import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig, type Plugin } from 'vitest/config';

// Relative Basis: funktioniert unter dem GitHub-Pages-Unterpfad und lokal gleichermaßen.
const base = process.env.RANGIERMEISTER_BASE ?? './';

function resolveCommit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'lokal';
  }
}

// GitHub Pages erlaubt keine eigenen Header, daher CSP als <meta>, nur im Build.
// Keine Fremdquellen: Schriften, Grafiken und Skripte werden lokal ausgeliefert.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  // Dropbox: Token-Endpunkt und API (Anmeldung selbst läuft als Seitenwechsel zu dropbox.com).
  // Claude-API: Szenarien generieren (nur mit eigenem API-Key, docs/Szenarien.md).
  "connect-src 'self' https://api.dropboxapi.com https://content.dropboxapi.com https://api.anthropic.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function contentSecurityPolicyPlugin(): Plugin {
  return {
    name: 'rangiermeister-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  base,
  plugins: [
    react(),
    contentSecurityPolicyPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: false, // eigenes public/manifest.webmanifest mit relativen Pfaden
      workbox: {
        // Cache-Name enthält den Commit: bei jedem Deploy neu, alte Caches werden beim Aktivieren gelöscht.
        cacheId: `rangiermeister-${resolveCommit()}`,
        // Neuer Service Worker übernimmt sofort alle offenen Tabs.
        skipWaiting: true,
        clientsClaim: true,
        // App-Shell, Schriften, Icons und verkleinerte Grafiken vorab cachen: offline nach Erstladen.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,webmanifest,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
    __BUILD_COMMIT__: JSON.stringify(resolveCommit()),
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // IndexedDB für Speicher-Tests (fake-indexeddb), sonst Node-Umgebung.
    setupFiles: ['tests/setup.ts'],
    // Tests laufen ohne den lokalen Dropbox-App-Key aus .env.local (unabhängig vom Rechner).
    env: { VITE_DROPBOX_APP_KEY: '' },
  },
});
