// Ereignisse: Mit eingeschaltetem Schalter beim Aufstellen, Basiswert 100 % und nur „Frisch
// gewartet“ feuert das Ereignis zu Beginn und nach jedem erledigten Auftrag; es erscheint als
// Fenster, der Stempel liegt danach auf der Lokkarte. Der Schalter wird für den nächsten
// Betriebstag gemerkt.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addFromLibrary, buildSwitchLayout, takeFirstOffer } from './helpers';

test('Ereignisse: Fenster zu Beginn und nach dem Auftrag, Stempel auf der Lokkarte', async ({
  page,
}) => {
  test.setTimeout(240_000);
  page.on('pageerror', (error) => {
    throw error;
  });
  await buildSwitchLayout(page);
  await addFromLibrary(page, 'loks', 0, '110');
  for (const index of [0, 1, 2]) await addFromLibrary(page, 'wagen', index, '100');

  // Einstellungen: Basiswerte 100 %, nur „Frisch gewartet“.
  await page.goto('./#/einstellungen');
  await page.evaluate(() => {
    localStorage.setItem(
      'rangiermeister.eventFrequencies',
      JSON.stringify(
        Object.fromEntries(
          [
            'locoChange',
            'wagonChange',
            'arrival',
            'pickup',
            'nightShift',
            'sound',
            'steam',
            'overhaul',
            'quietNight',
            'warningSignal',
            'crawl',
            'manualUncoupling',
            'locoDamage',
            'inspection',
            'disruption',
            'overheating',
            'singleWagons',
            'tidy',
            'serviced',
            'handSwap',
            'vintage',
            'modern',
          ].map((kind) => [kind, kind === 'serviced' ? 'normal' : 'off']),
        ),
      ),
    );
    localStorage.setItem('rangiermeister.baseChances', JSON.stringify({ trait: 100, event: 100 }));
  });

  await page.goto('./');
  await page.getByRole('button', { name: 'Neuen Betriebstag starten' }).click();
  await page.getByRole('button', { name: /Weichenstraße/ }).click();
  await page.getByRole('switch', { name: 'Bonus-Eigenschaften (positiv)' }).uncheck();
  const eventsSwitch = page.getByRole('switch', { name: 'Betriebsbedingungen und Ereignisse' });
  await expect(eventsSwitch).not.toBeChecked();
  await eventsSwitch.check();
  await page.getByRole('switch', { name: 'Schwere Aufträge' }).uncheck();
  await page.getByRole('slider', { name: /Wagen/ }).fill('3');
  await page.getByRole('button', { name: 'Zufällig ergänzen' }).click();
  await page.getByRole('button', { name: 'Betriebstag starten' }).click();
  await expect(page.getByText('Ereignisse 100 %')).toBeVisible();
  await page.getByRole('button', { name: 'Aufstellung bestätigen' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ja, steht so auf der Anlage' })
    .click();

  // Zu Beginn: Fenster mit Erklärung; annehmen.
  const dialog = page.getByRole('dialog', { name: 'Ereignis: Frisch gewartet' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toContainText('Negative Eigenschaften der Loks ruhen');
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/event-${test.info().project.name}.png` });
  await dialog.getByRole('button', { name: 'Bedingung annehmen' }).click();
  await expect(dialog).toHaveCount(0);
  // Aktive Bedingung als Tafel neben den Karten, Stempel auch auf der Betriebstagsseite.
  const plate = page.getByRole('article', { name: 'Ereignis Frisch gewartet' });
  await expect(plate).toContainText('Ereignis aktiv');
  await expect(plate).toContainText('gilt für den nächsten Auftrag');
  await expect(page.locator('.loco-card__stamp', { hasText: 'Frisch gewartet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ereignis ziehen' })).toHaveCount(0);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/event-plate-${test.info().project.name}.png`,
      fullPage: true,
    });

  // Stempel auf der Lokkarte bei den Angeboten.
  await page.getByRole('button', { name: 'Aufträge anzeigen' }).click();
  await expect(page.locator('.order-card').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.loco-card__stamp', { hasText: 'Frisch gewartet' })).toBeVisible();
  await expect(plate).toBeVisible();

  // Auftrag ausführen: zurück auf der Betriebstagsseite (kein Szenario); das Ereignis feuert erneut.
  await takeFirstOffer(page);
  await expect(page.getByText(/Fahrten?, kürzeste im Modell/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Endzustand in die Erfassung übernehmen' }).click();
  await page.getByRole('button', { name: 'Auftrag ausgeführt' }).click();
  await expect(page.getByRole('heading', { name: 'Loks und Eigenschaften' })).toBeVisible();
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  // „Später“ schließt nur das Fenster; das Ereignis bleibt als Tafel offen, Aufträge warten.
  await dialog.getByRole('button', { name: 'Später' }).click();
  await expect(plate).toContainText('Entscheidung offen');
  await page.getByRole('button', { name: 'Aufträge anzeigen' }).click();
  await expect(page.getByRole('heading', { name: 'Ereignis offen' })).toBeVisible();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Überspringen' }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto('./#/betriebstag');
  // Kein Ereignis offen oder aktiv: keine Ereignistafel.
  await expect(page.getByRole('heading', { name: 'Ereignisse', exact: true })).toHaveCount(0);

  // Der Schalter steht beim nächsten Betriebstag wieder auf an.
  await page.getByRole('button', { name: 'Betriebstag beenden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Beenden' }).click();
  await page.goto('./');
  await page.getByRole('button', { name: 'Neuen Betriebstag starten' }).click();
  await page.getByRole('button', { name: /Weichenstraße/ }).click();
  await expect(eventsSwitch).toBeChecked();
  if (process.env.SHOTS) {
    await page.goto('./#/fuhrpark/loks');
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${process.env.SHOTS}/fleet-${test.info().project.name}.png`,
    });
  }
});
