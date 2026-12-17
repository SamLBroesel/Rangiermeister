import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectAccessible(page: Page) {
  // Einblendungen (z. B. Toast) erst abwarten, sonst misst axe Kontraste mitten im Übergang.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    result.violations.flatMap((violation) =>
      violation.nodes.map(
        (node) => `${violation.id}: ${node.target.join(' ')} ${node.failureSummary ?? ''}`,
      ),
    ),
  ).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('Startseite und Navigation', async ({ page }) => {
  await page.goto('./');
  await expect(
    page.getByRole('heading', { name: 'Dein Bahnhof. Dein Betriebstag.' }),
  ).toBeVisible();
  await expectAccessible(page);
  await page.goto('./#/einstellungen');
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  // Häufigkeit je Ereignisart, für alle Betriebstage; bleibt nach Neuladen erhalten.
  await page.getByRole('tab', { name: 'Ereignisse' }).click();
  const steam = page.getByRole('radiogroup', { name: 'Häufigkeit Dampfbetrieb' });
  await expect(steam.getByRole('radio', { name: 'selten' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await steam.getByRole('radio', { name: 'häufig' }).click();
  await page.reload();
  await page.getByRole('tab', { name: 'Ereignisse' }).click();
  await expect(
    page
      .getByRole('radiogroup', { name: 'Häufigkeit Dampfbetrieb' })
      .getByRole('radio', { name: 'häufig' }),
  ).toHaveAttribute('aria-checked', 'true');
  // Lokeigenschaften einzeln ausschalten bzw. gewichten.
  await page.getByRole('tab', { name: 'Lokeigenschaften' }).click();
  const motor = page.getByRole('radiogroup', { name: 'Häufigkeit Schwacher Motor' });
  await expect(motor.getByRole('radio', { name: 'normal' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await motor.getByRole('radio', { name: 'aus' }).click();
  await page.reload();
  await expect(
    page
      .getByRole('radiogroup', { name: 'Häufigkeit Schwacher Motor' })
      .getByRole('radio', { name: 'aus' }),
  ).toHaveAttribute('aria-checked', 'true');
  await expectAccessible(page);
  if (process.env.SHOTS) {
    await page.screenshot({
      path: `${process.env.SHOTS}/settings-${test.info().project.name}.png`,
      fullPage: true,
    });
  }
});

test('Beispielanlage ist schreibgeschützt; die Kopie ist mit geprüfter DKW freigebbar', async ({
  page,
}) => {
  await page.goto('./#/anlagen/beispiel/example-timesaver');
  await expect(page.locator('.trackplan__piece')).toHaveCount(54);
  await expect(page.locator('.editor__palette')).toHaveCount(0);
  await expect(page.getByText('Gleis G01 hat keine bestätigte Geometrie')).toHaveCount(0);
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Als eigene Anlage kopieren' }).click();
  await expect(page).toHaveURL(/#\/anlagen\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('button', { name: 'Freigeben' })).toBeEnabled();
  await page.getByRole('radio', { name: /Prüfung/ }).click();
  await expect(page.locator('.issue', { hasText: 'Anschlüsse nur abgeleitet' })).toHaveCount(0);
});

test('Neue Anlage: Gleise ansetzen, rückgängig, gespeichert nach Neuladen', async ({ page }) => {
  await page.goto('./#/anlagen');
  await page.getByRole('button', { name: 'Neue Anlage' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('E2E-Anlage');
  await page.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.locator('.editor__palette')).toBeVisible();

  for (const article of ['24188', '24130', '24977']) {
    await page.locator('.palette__item', { hasText: article }).click();
  }
  await expect(page.locator('.trackplan__piece')).toHaveCount(3);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.locator('.trackplan__piece')).toHaveCount(2);
  await expect(page.locator('.save-state')).toHaveText('Gespeichert');

  await page.reload();
  await expect(page.locator('.trackplan__piece')).toHaveCount(2);
  // Unverifizierte Geometrie (Bogenweiche 24671) ist gesperrt, die geprüfte DKW 24624 freigegeben.
  await expect(page.locator('.palette__item', { hasText: '24671' }).first()).toBeDisabled();
  await expect(page.locator('.palette__item', { hasText: '24624' })).toBeEnabled();
});

test('Fuhrpark: Wagen aus der Bibliothek übernehmen, abstellen, löschen', async ({ page }) => {
  await page.goto('./#/fuhrpark/wagen');
  await page.getByRole('button', { name: 'Aus Bibliothek', exact: true }).click();
  await page.locator('.library-picker__item').first().click();
  await page.getByRole('dialog').getByLabel('Länge über Puffer (mm)').fill('160');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
  const card = page.locator('.vehicle-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('160 mm');
  await expectAccessible(page);

  await card.getByRole('switch', { name: 'Einsatzbereit' }).click();
  await expect(card).toHaveClass(/is-off/);
  await card.getByRole('button', { name: /löschen/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(card).toHaveCount(0);
});
