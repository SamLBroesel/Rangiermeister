import { expect, test, type Page } from '@playwright/test';

// Kompletter Ablauf über die Oberfläche: kleine Anlage bauen und freigeben, Fahrzeuge anlegen,
// Betriebstag auslosen, verringerte Wagenzahl ausdrücklich annehmen, bestätigen, neu laden, beenden.

async function selectPieceInList(page: Page, pieceId: string) {
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.locator('.piece-table').getByRole('button', { name: pieceId, exact: true }).click();
}

async function buildReleasedLayout(page: Page) {
  await page.goto('./#/anlagen');
  await page.getByRole('button', { name: 'Neue Anlage' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Testbahnhof');
  await page.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.locator('.editor__palette')).toBeVisible();

  // G01, G02 gerade (G02 an G01/A), G03 Prellbock am Ende; G04 Prellbock an G01/B (außerhalb des Standorts).
  for (const article of ['24188', '24188', '24977']) {
    await page.locator('.palette__item', { hasText: article }).click();
  }
  await selectPieceInList(page, 'G01');
  await page.getByRole('button', { name: 'hier ansetzen' }).click();
  await page.locator('.palette__item', { hasText: '24977' }).click();
  await expect(page.locator('.trackplan__piece')).toHaveCount(4);

  // Standort mit G01–G03, Zufahrt G01/B (G02 hängt an G01/A), drei Wagenstellplätze und ein Lokstellplatz.
  await selectPieceInList(page, 'G01');
  await page.getByRole('radio', { name: 'Standorte' }).click();
  await page.getByLabel('Neuer Standort').fill('Ladegleis');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  for (const piece of ['G02', 'G03']) {
    await selectPieceInList(page, piece);
    await page.getByRole('radio', { name: 'Standorte' }).click();
    await page.getByRole('button', { name: 'Auswahl zuordnen' }).click();
  }
  await page.getByRole('combobox', { name: 'Zufahrt', exact: true }).selectOption('G01:B');
  await expect(page.getByText('Nutzlänge 454 mm ab Zufahrt · Prellbock')).toBeVisible();
  for (const [role, offset] of [
    ['wagon', '0'],
    ['wagon', '110'],
    ['wagon', '220'],
    ['locomotive', '330'],
  ] as const) {
    await page.getByLabel('Art des Stellplatzes').selectOption(role);
    await page.getByLabel('Abstand von der Zufahrt in mm').fill(offset);
    await page.getByRole('button', { name: 'Stellplatz', exact: true }).click();
  }
  await expect(page.locator('.slot-list li')).toHaveCount(4);

  await expect(page.locator('.save-state')).toHaveText('Gespeichert');
  await page.getByRole('button', { name: 'Freigeben' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Freigeben' }).click();
  await expect(page.getByText('Freigegeben', { exact: true }).first()).toBeVisible();
}

async function addFromLibrary(page: Page, kind: 'loks' | 'wagen', index: number, length: string) {
  await page.goto(`./#/fuhrpark/${kind}`);
  await page.getByRole('button', { name: 'Aus Bibliothek', exact: true }).click();
  await page.locator('.library-picker__item').nth(index).click();
  await page.getByRole('dialog').getByLabel('Länge über Puffer (mm)').fill(length);
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('Betriebstag: auslosen, bestätigen, nach Neuladen fortsetzen, beenden', async ({ page }) => {
  test.setTimeout(120_000);
  page.on('pageerror', (error) => {
    throw error;
  });
  await buildReleasedLayout(page);
  await addFromLibrary(page, 'loks', 0, '110');
  for (const index of [0, 1, 2]) await addFromLibrary(page, 'wagen', index, '100');
  // Ein unvermessener Wagen wird ausdrücklich ausgeschlossen.
  await page.getByRole('button', { name: 'Aus Bibliothek', exact: true }).click();
  await page.locator('.library-picker__item').nth(3).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();

  await page.goto('./');
  await page.getByRole('button', { name: 'Neuen Betriebstag starten' }).click();
  await expect(page.getByRole('button', { name: /Testbahnhof/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByText('Länge nicht vermessen')).toBeVisible();
  await page.getByLabel('Echter Würfel').fill('0');
  await expect(page.getByText('7 + 10 = 17 Wagen')).toBeVisible();
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/step2-${test.info().project.name}.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Aufstellung auslosen' }).click();

  // 17 Wagen passen nicht: kleinere Zahl wird angeboten, nicht stillschweigend gewählt.
  await expect(page.getByText('möglich sind 3')).toBeVisible();
  await page.getByRole('button', { name: 'Mit 3 Wagen aufstellen' }).click();
  await expect(page.locator('.track-strip__slot')).toHaveCount(4);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/wizard-${test.info().project.name}.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Übernehmen und aufstellen' }).click();

  await expect(page.getByText('Jetzt real aufstellen')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Jetzt real aufstellen')).toBeVisible();
  await page.getByRole('button', { name: 'Aufstellung bestätigen' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ja, steht so auf der Anlage' })
    .click();
  await expect(page.getByText('Bestätigter Anlagenzustand (Revision 1)')).toBeVisible();
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/session-${test.info().project.name}.png`,
      fullPage: true,
    });

  await page.goto('./');
  await page.reload();
  await page.getByRole('button', { name: 'Betriebstag fortsetzen' }).click();
  await expect(page.locator('.history__item')).toContainText(
    'Aufstellung auf „Testbahnhof“ bestätigt',
  );
  await page.getByRole('button', { name: 'Betriebstag beenden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Beenden' }).click();
  await expect(page.getByText('Kein Betriebstag offen')).toBeVisible();
  await expect(page.getByText('Frühere Betriebstage')).toBeVisible();
});
