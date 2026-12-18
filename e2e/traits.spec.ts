// Lokeigenschaft einsetzen (18.12.2026): Messingknopf „Einsetzen“ auf der Lokkarte, Fenster mit
// Optionen (Meisterdisponent), Abbrechen ohne Verbrauch, roter Stempel „Bereits eingesetzt“.
// Betriebstagsseite ohne „Lokeigenschaften im Spiel“, Verlauf im eigenen Fenster.
import { expect, test } from '@playwright/test';
import { addFromLibrary, buildSwitchLayout, takeFirstOffer } from './helpers';

test('Eigenschaft über die Lokkarte einsetzen, Verlauf im Fenster', async ({ page }) => {
  test.setTimeout(240_000);
  page.on('pageerror', (error) => {
    throw error;
  });
  await buildSwitchLayout(page);
  await addFromLibrary(page, 'loks', 0, '110');
  for (const index of [0, 1, 2]) await addFromLibrary(page, 'wagen', index, '100');

  // Nur Meisterdisponent (trait-08), Basiswert 100 %.
  await page.goto('./#/einstellungen');
  await page.evaluate(() => {
    localStorage.setItem(
      'rangiermeister.traitFrequencies',
      JSON.stringify(
        Object.fromEntries(
          Array.from({ length: 19 }, (_, index) => {
            const id = `trait-${String(index + 1).padStart(2, '0')}`;
            return [id, id === 'trait-08' ? 'normal' : 'off'];
          }),
        ),
      ),
    );
    localStorage.setItem('rangiermeister.baseChances', JSON.stringify({ trait: 100, event: 0 }));
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Neuen Betriebstag starten' }).click();
  await page.getByRole('button', { name: /Weichenstraße/ }).click();
  await page.getByRole('switch', { name: 'Malus-Eigenschaften (negativ)' }).uncheck();
  await page.getByRole('switch', { name: 'Schwere Aufträge' }).uncheck();
  await page.getByRole('slider', { name: /Wagen/ }).fill('3');
  await page.getByRole('button', { name: 'Zufällig ergänzen' }).click();
  await page.getByRole('button', { name: 'Betriebstag starten' }).click();
  await page.getByRole('button', { name: 'Aufstellung bestätigen' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ja, steht so auf der Anlage' })
    .click();

  // Betriebstagsseite: keine Regelliste, Verlauf nur im Fenster.
  await expect(page.getByRole('heading', { name: 'Loks und Eigenschaften' })).toBeVisible();
  await expect(page.getByText('Meisterdisponent').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lokeigenschaften im Spiel' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Verlauf' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Verlauf' }).click();
  const history = page.getByRole('dialog', { name: 'Verlauf' });
  await expect(history).toContainText('Aufstellung auf');
  await history.getByRole('button', { name: 'Schließen' }).last().click();
  await expect(history).toBeHidden();

  // Auftrag wählen: Knopf auf der Lokkarte öffnet das Fenster mit den Optionen.
  await page.getByRole('button', { name: 'Aufträge anzeigen' }).click();
  await expect(page.locator('.order-card').first()).toBeVisible({ timeout: 60_000 });
  await takeFirstOffer(page);
  const use = page.getByRole('button', { name: /^Meisterdisponent mit .* einsetzen$/ });
  await expect(use).toBeVisible({ timeout: 60_000 });
  if (process.env.SHOTS)
    await page
      .locator('.loco-card')
      .first()
      .screenshot({
        path: `${process.env.SHOTS}/trait-button-${test.info().project.name}.png`,
      });
  await use.click();
  const dialog = page.getByRole('dialog', { name: 'Eigenschaft einsetzen: Meisterdisponent' });
  await expect(dialog).toBeVisible();
  // Alternativen werden sofort gezogen.
  await expect(dialog.getByText('Varianten werden gelöst und geprüft …')).toHaveCount(0, {
    timeout: 60_000,
  });
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/trait-dialog-${test.info().project.name}.png`,
    });
  // Abbrechen: nichts verbraucht, Knopf bleibt.
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(dialog).toBeHidden();
  await expect(use).toBeEnabled();
  await expect(page.locator('.loco-card__stamp', { hasText: 'Bereits eingesetzt' })).toHaveCount(0);

  // Erneut öffnen und, wenn eine lösbare Alternative gezogen wurde, übernehmen.
  await use.click();
  await expect(dialog.getByText('Varianten werden gelöst und geprüft …')).toHaveCount(0, {
    timeout: 60_000,
  });
  const drawn = dialog.locator('.location-choice__option:not([disabled])', { hasText: 'gezogen' });
  if ((await drawn.count()) > 0) {
    await drawn.first().click();
    await dialog.getByRole('button', { name: 'Diese Standorte übernehmen' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator('.loco-card__stamp', { hasText: 'Bereits eingesetzt' }),
    ).toBeVisible();
    await expect(use).toHaveCount(0);
  } else {
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  }
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/trait-card-${test.info().project.name}.png`,
      fullPage: true,
    });
});
