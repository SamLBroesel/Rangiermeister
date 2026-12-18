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

// Weichenanlage über die Oberfläche: Ausziehgleis – Weiche – zwei Stumpfgleise.
async function chain(page: Page, articles: string[]) {
  for (const article of articles) {
    await page.locator('.palette__item', { hasText: article }).click();
  }
}

async function attachAtFirstOpenPort(page: Page, pieceId: string) {
  await selectPieceInList(page, pieceId);
  await page.getByRole('button', { name: 'hier ansetzen' }).first().click();
}

async function addLocation(
  page: Page,
  index: number,
  name: string,
  pieces: string[],
  access: string,
) {
  const [first, ...rest] = pieces;
  await selectPieceInList(page, first ?? '');
  await page.getByRole('radio', { name: 'Standorte' }).click();
  await page.getByLabel('Neuer Standort').fill(name);
  await page.getByRole('button', { name: 'Anlegen' }).click();
  const editor = page.locator('.location-editor').nth(index);
  // Standorte sind einklappbar (Issue #5) und nach einem Tabwechsel wieder zu.
  const expand = async () => {
    const toggle = page.getByRole('button', { name: `${name} aufklappen` });
    if (await toggle.count()) await toggle.click();
  };
  for (const piece of rest) {
    await selectPieceInList(page, piece);
    await page.getByRole('radio', { name: 'Standorte' }).click();
    await expand();
    await editor.getByRole('button', { name: 'Auswahl zuordnen' }).click();
  }
  await expand();
  await editor.getByRole('combobox', { name: /^Zufahrt/ }).selectOption(access);
  // Standard: Wagen erlaubt; zusätzlich Loks erlauben (keine festen Positionen mehr).
  await editor.getByLabel('Loks', { exact: true }).check();
  await expect(editor.getByText('Nutzlänge 454 mm ab Zufahrt · Prellbock')).toBeVisible();
}

export async function buildSwitchLayout(page: Page) {
  await page.goto('./#/anlagen');
  await page.getByRole('button', { name: 'Neue Anlage' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Weichenstraße');
  await page.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.locator('.editor__palette')).toBeVisible();

  // G01 Weiche; Ausziehgleis G02–G04 an G01/A; Gleis 1 G05–G07 an G01/B; Gleis 2 G08–G10 an G01/C.
  await chain(page, ['24611', '24188', '24188', '24977']);
  await attachAtFirstOpenPort(page, 'G01');
  await chain(page, ['24188', '24188', '24977']);
  await attachAtFirstOpenPort(page, 'G01');
  await chain(page, ['24188', '24188', '24977']);
  await expect(page.locator('.trackplan__piece')).toHaveCount(10);

  await addLocation(page, 0, 'Gleis 1', ['G05', 'G06', 'G07'], 'G05:A');
  await addLocation(page, 1, 'Gleis 2', ['G08', 'G09', 'G10'], 'G08:A');

  await expect(page.locator('.save-state')).toHaveText('Gespeichert');
  await page.getByRole('button', { name: 'Freigeben' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Freigeben' }).click();
  await expect(page.getByText('Freigegeben', { exact: true }).first()).toBeVisible();
}

/** Auswahl auf der Angebotsseite: erst Auftrag, dann Lok, erst dann übernehmen. */
export async function takeFirstOffer(page: Page) {
  const take = page.getByRole('button', { name: 'Auftrag und Lok wählen' });
  await expect(take).toBeDisabled();
  await page
    .getByRole('radiogroup', { name: 'Auftrag wählen' })
    .getByRole('radio')
    .first()
    .check({ force: true });
  await expect(take).toBeDisabled();
  await page
    .getByRole('radiogroup', { name: 'Lok wählen' })
    .getByRole('radio')
    .first()
    .check({ force: true });
  await page.getByRole('button', { name: /^Auftrag mit .* übernehmen$/ }).click();
}
