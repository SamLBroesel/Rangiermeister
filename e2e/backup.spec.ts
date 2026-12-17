// Phase 7: Datensicherung (Export → Daten löschen → Import mit Vorschau) und Offline-Betrieb.
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test('Sicherung exportieren, Daten verlieren und wieder importieren', async ({ page }) => {
  await page.goto('./#/anlagen/beispiel/example-timesaver');
  await page.getByRole('button', { name: 'Als eigene Anlage kopieren' }).click();
  await expect(page).toHaveURL(/#\/anlagen\/[0-9a-f-]{36}$/);

  await page.goto('./#/einstellungen');
  await page.getByRole('tab', { name: 'Allgemein' }).click();
  await expect(page.getByRole('heading', { name: 'Datensicherung' })).toBeVisible();
  await expectAccessible(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sicherung exportieren' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^rangiermeister-sicherung-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const file = await download.path();
  const backup = JSON.parse(await readFile(file, 'utf8')) as {
    format: string;
    data: { layouts: unknown[] };
  };
  expect(backup.format).toBe('rangiermeister-backup');
  expect(backup.data.layouts).toHaveLength(1);
  expect(JSON.stringify(backup)).not.toMatch(/access_token|refresh_token/);

  // Alle lokalen Daten löschen (wie ein neues Gerät).
  await page.evaluate(async () => {
    const databases = await indexedDB.databases();
    await Promise.all(
      databases.map(
        (db) =>
          new Promise<void>((resolve) => {
            const request = indexedDB.deleteDatabase(db.name ?? '');
            request.onsuccess = request.onerror = request.onblocked = () => resolve();
          }),
      ),
    );
  });
  await page.reload();
  await page.goto('./#/anlagen');
  await expect(page.getByText('Timesaver René Helbig (Kopie)')).toHaveCount(0);

  await page.goto('./#/einstellungen');
  await page.getByRole('tab', { name: 'Allgemein' }).click();
  await page.getByLabel('Sicherung importieren …').setInputFiles(file);
  await expect(page.getByRole('table', { name: 'Vorschau des Imports' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Anlagen 1 1/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Import übernehmen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Zusammenführen' }).click();
  await expect(page.getByText(/Import abgeschlossen/)).toBeVisible();

  await page.goto('./#/anlagen');
  await expect(page.getByText(/Timesaver.*Kopie/).first()).toBeVisible();
});

test.describe('Offline', () => {
  test.use({ serviceWorkers: 'allow' });

  test('App läuft nach dem ersten Laden ohne Netz', async ({
    page,
    context,
    browserName,
  }, info) => {
    test.skip(info.project.name !== 'desktop' || browserName !== 'chromium', 'einmal genügt');
    await page.goto('./');
    // Erstinstallation: Der Service Worker cacht die App-Shell, übernimmt die Seite aber erst nach
    // dem nächsten Laden (kein clientsClaim, Updates nur mit Zustimmung).
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.active?.state;
    });
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
      .toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Dein Bahnhof. Dein Betriebstag.' }),
    ).toBeVisible();
    await page.goto('./#/anlagen/beispiel/example-timesaver');
    await expect(page.locator('.trackplan__piece')).toHaveCount(54);
    await page.goto('./#/einstellungen');
    await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
    await context.setOffline(false);
  });
});
