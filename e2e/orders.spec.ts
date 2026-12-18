import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addFromLibrary, selectPieceInList } from './helpers';

// Weichenanlage über die Oberfläche: Ausziehgleis – Weiche – zwei Stumpfgleise. Danach
// Betriebstag bestätigen und Auftragsangebote mit Lösungsnachweis erzeugen lassen.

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

async function buildSwitchLayout(page: Page) {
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
async function takeFirstOffer(page: Page) {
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

test('Aufträge: nur Angebote mit Lösungsnachweis, Schwierigkeit aus der Aufstellung', async ({
  page,
}) => {
  test.setTimeout(180_000);
  page.on('pageerror', (error) => {
    throw error;
  });
  await buildSwitchLayout(page);
  await addFromLibrary(page, 'loks', 0, '110');
  for (const index of [0, 1, 2]) await addFromLibrary(page, 'wagen', index, '100');

  await page.goto('./');
  await page.getByRole('button', { name: 'Neuen Betriebstag starten' }).click();
  await page.getByRole('button', { name: /Weichenstraße/ }).click();
  // Eine negative Eigenschaft der einzigen Lok kann auf dieser kleinen Anlage jeden Auftrag
  // ausschließen (korrektes Verhalten). Für einen stabilen Ablauf nur Bonus-Eigenschaften.
  await page.getByRole('switch', { name: 'Malus-Eigenschaften (negativ)' }).uncheck();
  // Spielende nach einem erledigten Auftrag.
  await page.getByRole('radio', { name: 'Nach Aufträgen' }).click();
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Zahl der Aufträge bis Spielende verringern' }).click();
  }
  // Angebotene Schwierigkeiten werden beim Aufstellen festgelegt: keine schweren Aufträge.
  await page.getByRole('switch', { name: 'Schwere Aufträge' }).uncheck();
  await page.getByRole('slider', { name: /Wagen/ }).fill('3');
  await page.getByRole('button', { name: 'Zufällig ergänzen' }).click();
  await expect(page.getByText('1 Lok, 3 Wagen aufgestellt')).toBeVisible();
  await page.getByRole('button', { name: 'Betriebstag starten' }).click();
  await expect(page.getByRole('button', { name: 'Aufstellung bestätigen' })).toBeVisible();
  await expect(page.locator('.loco-trait').getByText('(Negativ)')).toHaveCount(0);
  await page.getByRole('button', { name: 'Aufstellung bestätigen' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ja, steht so auf der Anlage' })
    .click();

  await page.getByRole('button', { name: 'Aufträge anzeigen' }).click();
  await expect(page.getByRole('heading', { name: 'Auftragsangebote' })).toBeVisible();
  const cards = page.locator('.order-card');
  await expect(cards.first()).toBeVisible({ timeout: 60_000 });
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(3);
  // Spielkarte: Standorte mit Bild bzw. Symbol, Nachweis nur intern (nicht auf der Karte).
  await expect(cards.first().locator('.order-card__location').first()).toBeVisible();
  await expect(cards.first()).not.toContainText('nachgewiesen');
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/orders-${test.info().project.name}.png`,
      fullPage: true,
    });

  // Kein Schwierigkeitsfilter mehr im Betriebstag; schwere Aufträge sind ausgeschlossen.
  await expect(page.getByRole('radio', { name: 'Leicht' })).toHaveCount(0);
  const labels = await page.locator('.order-card .difficulty__label').allTextContents();
  for (const label of labels) expect(label).not.toBe('Schwer');

  // Direktaufruf nach Neuladen: dieselben Angebote (fester Seed je Zustand).
  const texts = await page.locator('.order-card__text').allTextContents();
  await page.reload();
  await expect(cards.first()).toBeVisible({ timeout: 60_000 });
  expect(await page.locator('.order-card__text').allTextContents()).toEqual(texts);

  // Auswahl: übrige Angebote verfallen, Lok (einzige geeignete) ist gesetzt, Musterlösung optional.
  await expect(cards.first()).toBeVisible({ timeout: 60_000 });
  await takeFirstOffer(page);
  await expect(page.getByText('Auftrag 001', { exact: false }).first()).toBeVisible();
  // Seit #26: Lok- und Auftragskarte oben, beide als gewählt markiert.
  await expect(page.getByRole('article', { name: 'BR 362' })).toBeVisible();
  await expect(page.locator('.pick.is-selected')).toHaveCount(2);
  await expect(page.locator('.solution-steps')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ersten Schritt zeigen' }).click();
  await expect(page.locator('.solution-steps li')).toHaveCount(1);
  await expect(page.locator('.solution-steps li').first()).toContainText('fährt von');
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/active-order-${test.info().project.name}.png`,
      fullPage: true,
    });

  // Nach Neuladen bleibt der Auftrag samt aufgedecktem Schritt erhalten.
  await page.reload();
  await expect(page.locator('.solution-steps li')).toHaveCount(1);
  await page.goto('./#/betriebstag/auftraege');
  await expect(page.getByRole('heading', { name: 'Auftrag gewählt' })).toBeVisible();
  await page.getByRole('button', { name: 'Zum gewählten Auftrag' }).click();

  await page.getByRole('button', { name: 'Auswahl verwerfen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page.getByRole('heading', { name: 'Auftragsangebote' })).toBeVisible();
  await expect(cards.first()).toBeVisible({ timeout: 60_000 });

  // Phase 5: neu wählen, Zwischenstand erfassen (Lösung wird neu berechnet), Ausführung melden.
  await takeFirstOffer(page);
  await expect(page.getByText('Auftrag 002').first()).toBeVisible();
  // Rangierpositionen (weichenfreie Gleise ohne Standort) stehen beim Zwischenstand zur Wahl.
  await page.locator('.setup-slots__details summary').click();
  await expect(page.getByText(/Rangierposition 1/).first()).toBeVisible();
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/record-${test.info().project.name}.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Zwischenstand speichern' }).click();
  const recomputing = page.getByText(
    'Die Musterlösung wird aus dem erfassten Zustand neu berechnet',
  );
  await expect(recomputing).toBeVisible();
  await expect(recomputing).toBeHidden({ timeout: 60_000 });
  await expect(page.getByText(/Fahrten?, kürzeste im Modell/)).toBeVisible({ timeout: 60_000 });
  // Abschluss prüft nur die erfasste Aufstellung und ändert sie nie: unverändert ist das Ziel
  // nicht erfüllt, der Auftrag bleibt offen und die Erfassung bleibt, wie sie ist.
  const listBefore = await page.locator('.setup-slots__details').first().textContent();
  await page.getByRole('button', { name: 'Auftrag ausgeführt' }).click();
  await expect(page.getByText('Auftrag nicht abgeschlossen: Ziel nicht erfüllt')).toBeVisible();
  await expect(page.getByText('Auftrag 002').first()).toBeVisible();
  expect(await page.locator('.setup-slots__details').first().textContent()).toBe(listBefore);
  // Wie in der Musterlösung rangiert: Endzustand ausdrücklich übernehmen, dann melden.
  await page.getByRole('button', { name: 'Endzustand in die Erfassung übernehmen' }).click();
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/complete-${test.info().project.name}.png`,
      fullPage: true,
    });
  const axe2 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe2.violations.map((violation) => violation.id)).toEqual([]);
  await page.getByRole('button', { name: 'Auftrag ausgeführt' }).click();

  // Spielende erreicht: keine neuen Angebote, Betriebstag beenden, Historie.
  await expect(page.getByRole('heading', { name: 'Spielende erreicht' })).toBeVisible();
  await page.getByRole('button', { name: 'Zum Betriebstag' }).click();
  await page.getByRole('button', { name: 'Betriebstag beenden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Beenden' }).click();
  await page.goto('./#/historie');
  await expect(page.getByRole('heading', { name: 'Historie' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'erledigt' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'verworfen' })).toBeVisible();
  const axe3 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe3.violations.map((violation) => violation.id)).toEqual([]);

  // Phase 6: gespielten Betriebstag als Szenario speichern und starten.
  await page.getByPlaceholder('Name des Szenarios').fill('Morgenschicht');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.goto('./#/szenarien');
  const own = page.locator('.scenario-card', { hasText: 'Morgenschicht' });
  await expect(own).toBeVisible();
  // Mitgeliefertes Szenario: gegen die Anlage geprüft und übernommen, noch nicht gespielt.
  const builtIn = page.locator('.scenario-card', { hasText: 'Montagmorgen an der Übergabe' });
  await expect(builtIn.getByRole('button', { name: 'Starten' })).toBeVisible({ timeout: 60_000 });
  await expect(builtIn.locator('.scenario-card__stats')).toContainText('0×');
  await builtIn.getByRole('button', { name: 'Info' }).click();
  await expect(page.getByRole('dialog').getByText('Noch nicht gespielt.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
  // Ohne API-Key ist das Generieren gesperrt.
  await expect(page.getByRole('button', { name: 'Szenario generieren' })).toBeDisabled();
  const axe4 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe4.violations.map((violation) => violation.id)).toEqual([]);
  // Filter und Sortierung: Herkunft „Aus Betriebstag“ zeigt nur das eigene Szenario.
  const filters = page.getByRole('group', { name: 'Filter und Sortierung' });
  await filters.getByLabel('Herkunft').selectOption('session');
  await expect(own).toBeVisible();
  await expect(builtIn).toHaveCount(0);
  // Lok: alle Loks der Szenarien stehen zur Wahl.
  await expect(filters.getByLabel('Lok').locator('option')).not.toHaveCount(1);
  await filters.getByLabel('Sortierung').selectOption('steps');
  await filters.getByLabel('Richtung').selectOption('desc');
  await filters.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(builtIn).toBeVisible();
  await expect(filters.getByLabel('Sortierung')).toHaveValue('standard');
  await own.getByRole('button', { name: 'Starten' }).click();
  await expect(page.getByText('Szenario', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Aufstellung bestätigen' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ja, steht so auf der Anlage' })
    .click();
  await page.getByRole('button', { name: 'Aufträge anzeigen' }).click();
  await expect(page.getByRole('heading', { name: 'Szenarioauftrag 1 von 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Szenarioauftrag übernehmen' })).toBeVisible({
    timeout: 60_000,
  });
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/scenario-${test.info().project.name}.png`,
      fullPage: true,
    });

  // Szenario abschließen: Zusammenfassung mit Dauer und Platz, Name, dann frei weiterspielen.
  await page.getByRole('button', { name: 'Szenarioauftrag übernehmen' }).click();
  await page.getByRole('button', { name: 'Endzustand in die Erfassung übernehmen' }).click();
  await page.getByRole('button', { name: 'Auftrag ausgeführt' }).click();
  await expect(page.getByRole('heading', { name: 'Spielende erreicht' })).toBeVisible();
  const summary = page.getByLabel('Zusammenfassung');
  await expect(summary).toContainText('Dauer');
  await expect(summary).toContainText('1.');
  await expect(page.getByRole('button', { name: 'Zum Betriebstag' })).toHaveCount(0);
  const name = page.getByLabel('Name für die Rangliste');
  await expect(name).toHaveValue('André');
  await name.fill('Testperson');
  const axe5 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe5.violations.map((violation) => violation.id)).toEqual([]);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/scenario-finish-${test.info().project.name}.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Betriebstag fortsetzen' }).click();
  await expect(page.getByRole('button', { name: 'Betriebstag beenden' })).toBeVisible();
  await page.goto('./#/betriebstag/auftraege');
  await expect(page.getByRole('heading', { name: 'Auftragsangebote' })).toBeVisible({
    timeout: 60_000,
  });
  await page.goto('./#/szenarien');
  await own.getByRole('button', { name: 'Info' }).click();
  await expect(page.getByRole('dialog').getByRole('cell', { name: 'Testperson' })).toBeVisible();
});
