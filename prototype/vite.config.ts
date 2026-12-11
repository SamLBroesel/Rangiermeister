import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig, type Plugin } from 'vitest/config';

// Unterpfad auf GitHub Pages; in einer späteren CI aus dem Repository-Namen setzen. Lokal: relativ.
const base = process.env.RANGIERMEISTER_BASE ?? './';
const projectRoot = fileURLToPath(new URL('..', import.meta.url));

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
  "connect-src 'self' https://api.dropboxapi.com https://content.dropboxapi.com",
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
  // .env.local (VITE_DROPBOX_APP_KEY) liegt im Projektstamm, gemeinsam für alle Teilprojekte.
  envDir: projectRoot,
  server: {
    // data/ und branding/ liegen außerhalb von prototype/ und werden direkt importiert.
    fs: { allow: [projectRoot] },
  },
  plugins: [
    react(),
    contentSecurityPolicyPlugin(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: false, // eigenes public/manifest.webmanifest mit relativen Pfaden
      workbox: {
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
  },
});
