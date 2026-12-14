import { expect, type Page } from '@playwright/test';

export async function selectPieceInList(page: Page, pieceId: string) {
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.locator('.piece-table').getByRole('button', { name: pieceId, exact: true }).click();
}

export async function addFromLibrary(
  page: Page,
  kind: 'loks' | 'wagen',
  index: number,
  length: string,
) {
  await page.goto(`./#/fuhrpark/${kind}`);
  await page.getByRole('button', { name: 'Aus Bibliothek', exact: true }).click();
  await page.locator('.library-picker__item').nth(index).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Länge über Puffer (mm)').fill(length);
  // Die Fahrzeugdatenbank enthält auch nicht einsatzbereite Fahrzeuge; für die Tests einschalten.
  const available = dialog.getByRole('switch', { name: 'Einsatzbereit' });
  if (!(await available.isChecked())) await available.click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
