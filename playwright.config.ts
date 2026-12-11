import { defineConfig, devices } from '@playwright/test';

const port = 4173;
// Lokal wird das installierte Edge genutzt, in CI das von Playwright installierte Chromium.
const channel = process.env.CI ? {} : { channel: 'msedge' };

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  // Mehrere Edge-Instanzen parallel überlasten Entwicklerrechner (axe, Bilder): begrenzen.
  workers: 2,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}/`,
    trace: 'retain-on-failure',
    // Offline-Verhalten wird hier nicht getestet; die Registrierung des Service Workers in jedem
    // frischen Kontext führte sporadisch zu abgebrochenen Erstaufrufen (ERR_ABORTED).
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], ...channel } },
    {
      name: 'tablet-landscape',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1180, height: 820 },
        hasTouch: true,
        ...channel,
      },
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, ...channel },
    },
  ],
  // Testet den fertigen Build (npm run build vorher), nicht den Dev-Server.
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !process.env.CI,
  },
});
