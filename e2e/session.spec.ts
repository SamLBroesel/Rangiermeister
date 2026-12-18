import { expect, test, type Page } from '@playwright/test';
import { addFromLibrary, selectPieceInList } from './helpers';

// Kompletter Ablauf über die Oberfläche: kleine Anlage bauen und freigeben, Fahrzeuge anlegen,
// Anlage wählen, Aufstellung ergänzen und von Hand ändern, starten, bestätigen, neu laden, beenden;
// der Endzustand wird zum Zustand der Anlage.

/** Standorte sind einklappbar (Issue #5) und nach einem Tabwechsel wieder zu. */
async function expandLocation(page: Page, name: string) {
  const toggle = page.getByRole('button', { name: `${name} aufklappen` });
  if (await toggle.count()) await toggle.click();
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
    await expandLocation(page, 'Ladegleis');
    await page.getByRole('button', { name: 'Auswahl zuordnen' }).click();
  }
  await expandLocation(page, 'Ladegleis');
  await page.getByRole('combobox', { name: /^Zufahrt/ }).selectOption('G01:B');
  await expect(page.getByText('Nutzlänge 454 mm ab Zufahrt · Prellbock')).toBeVisible();
  // Standard: Wagen erlaubt; zusätzlich Loks erlauben (keine festen Positionen mehr).
  await page.getByLabel('Loks', { exact: true }).check();
  // Lokschuppen als Funktion an- und wieder abwählen (Optionen untereinander).
  const shed = page.getByRole('checkbox', { name: /^Lokschuppen/ });
  await shed.check();
  await expect(shed).toBeChecked();
  if (process.env.SHOTS)
    await page.locator('.location-editor__allow').screenshot({
      path: `${process.env.SHOTS}/location-options-${test.info().project.name}.png`,
    });
  await shed.uncheck();

  await expect(page.locator('.save-state')).toHaveText('Gespeichert');
  await page.getByRole('button', { name: 'Freigeben' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Freigeben' }).click();
  await expect(page.getByText('Freigegeben', { exact: true }).first()).toBeVisible();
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
  // Bibliotheksfahrzeuge bringen ihre Länge mit; für den Test ohne Länge speichern.
  await page.getByRole('dialog').getByLabel('Länge über Puffer (mm)').fill('');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();

  await page.goto('./');
  await page.getByRole('button', { name: 'Neuen Betriebstag starten' }).click();
  await page.getByRole('button', { name: /Testbahnhof.*Noch nichts aufgestellt/ }).click();
  for (const section of ['1. Optionen', '2. Verfügbare Fahrzeuge', '3. Aufstellplan']) {
    await expect(page.getByRole('heading', { name: section })).toBeVisible();
  }
  // Spielmodus und Spielende stehen in den Optionen, der Ereignisschalter seit 18.12.2026 bei den
  // Lokeigenschaften.
  await expect(page.getByRole('heading', { name: 'Spielmodus und Spielende' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Lokeigenschaften und Ereignisse' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: '4. Spielregeln' })).toHaveCount(0);
  await expect(page.getByText('Länge nicht vermessen')).toBeVisible();
  // 454 mm ÷ 110 mm = 4 Positionen; höchstens 80 % = 3 Wagen.
  const wagonSlider = page.getByRole('slider', { name: /Wagen/ });
  await expect(wagonSlider).toHaveAttribute('max', '3');
  await expect(wagonSlider).toHaveValue('2'); // Vorschlag: Mitte des Bereichs
  await wagonSlider.fill('3');
  await expect(wagonSlider).toHaveValue('3');
  await expect(
    page.getByRole('button', { name: /Fahrzeug auf Position \d auf Ladegleis stellen/ }),
  ).toHaveCount(4);

  await page.getByRole('button', { name: 'Zufällig ergänzen' }).click();
  await expect(page.getByText('1 Lok, 3 Wagen aufgestellt')).toBeVisible();
  // Nichts mehr zu ergänzen: es passiert nichts.
  await page.getByRole('button', { name: 'Zufällig ergänzen' }).click();
  await expect(page.getByText('1 Lok, 3 Wagen aufgestellt')).toBeVisible();

  // Von Hand: ein Fahrzeug entfernen und auf einer freien Position wieder aufstellen.
  await page
    .getByRole('button', { name: /von Position \d auf Ladegleis entfernen/ })
    .last()
    .click();
  await expect(page.locator('.setup-plan__slot.is-filled')).toHaveCount(3);
  await page
    .getByRole('button', { name: /Fahrzeug auf Position \d auf Ladegleis stellen/ })
    .click();
  const picker = page.getByRole('dialog', { name: 'Fahrzeug auswählen' });
  await expect(picker.getByText('Alle verfügbaren stehen bereits auf der Anlage.')).toBeVisible();
  await picker.locator('.setup-tile').first().click();
  await expect(page.getByText('1 Lok, 3 Wagen aufgestellt')).toBeVisible();
  await expect(page.locator('.setup-plan__slot.is-filled')).toHaveCount(4);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/setup-${test.info().project.name}.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Betriebstag starten' }).click();

  await expect(page.getByText('Jetzt real aufstellen')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Jetzt real aufstellen')).toBeVisible();
  await page.getByRole('button', { name: 'Aufstellung bestätigen' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ja, steht so auf der Anlage' })
    .click();
  // Seit #28 ist der bestätigte Zustand direkt als Gleisplan editierbar (ohne eigenen Knopf).
  await expect(page.getByRole('button', { name: 'Aufstellung bestätigen' })).toHaveCount(0);
  const editor = page.locator('.panel', { hasText: 'Passt die Aufstellung nicht' });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Zustand speichern' })).toHaveCount(0);

  // Korrigieren per Ziehen und Ablegen: erstes Fahrzeug auf die letzte Position ziehen (Tausch).
  const names = editor.locator('.setup-slot__name');
  const before = await names.allTextContents();
  const movable = editor.locator('.setup-plan__position.is-movable');
  await editor.locator('.setup-plan').first().scrollIntoViewIfNeeded();
  const from = await movable.first().boundingBox();
  const to = await movable.last().boundingBox();
  if (!from || !to) throw new Error('Positionen nicht sichtbar');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  const after = await names.allTextContents();
  expect(after[0]).toBe(before[before.length - 1]);
  expect(after[after.length - 1]).toBe(before[0]);

  if (test.info().project.use.hasTouch) {
    // Touchscreen: kurzes Wischen verschiebt nichts; Halten, dann Ziehen tauscht zurück.
    const client = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    // Nach jedem Tausch kann sich der Plan verschieben (Speichern-Knopf): jedes Mal neu messen.
    const centers = async () => {
      const first = await movable.first().boundingBox();
      const last = await movable.last().boundingBox();
      if (!first || !last) throw new Error('Positionen nicht sichtbar');
      return {
        a: { x: first.x + first.width / 2, y: first.y + first.height / 2 },
        b: { x: last.x + last.width / 2, y: last.y + last.height / 2 },
      };
    };
    let { a, b } = await centers();
    await touch('touchStart', a.x, a.y);
    for (let i = 1; i <= 6; i++) await touch('touchMove', a.x + ((b.x - a.x) * i) / 6, a.y);
    await touch('touchEnd', b.x, b.y);
    await expect(names).toHaveText(after);
    ({ a, b } = await centers());
    await touch('touchStart', a.x, a.y);
    // Nach dem Halten erscheint das gezogene Fahrzeug.
    await expect(editor.locator('.setup-plan__ghost')).toBeVisible();
    // Das gezogene Fahrzeug schwebt knapp über dem Finger (halbe Höhe + 24 px); abgelegt wird
    // unter dem Fahrzeug. Halbe Positionshöhe aus dem Plan messen.
    const box = await movable.last().locator('.setup-plan__slot').boundingBox();
    const lift = (box ? Math.min(box.width, box.height) / 2 : 0) + 24;
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y + lift - a.y) * i) / 8);
    }
    await touch('touchEnd', b.x, b.y + lift);
    await expect(names).toHaveText(before);
    // Antippen wählt; die Leiste bietet Abbrechen.
    ({ a } = await centers());
    await page.touchscreen.tap(a.x, a.y);
    const bar = editor.locator('.setup-plan__hint.is-active');
    await expect(bar).toBeVisible();
    await bar.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(bar).toHaveCount(0);
    // Antippen, dann Ziel antippen: tauscht wieder.
    ({ a, b } = await centers());
    await page.touchscreen.tap(a.x, a.y);
    await page.touchscreen.tap(b.x, b.y);
    await expect(names).toHaveText(after);
  }
  await editor.getByRole('button', { name: 'Zustand speichern' }).click();
  await expect(page.getByText('Zustand gespeichert.')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Zustand speichern' })).toHaveCount(0);
  await page.reload();
  await expect(names).toHaveText(after);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/session-${test.info().project.name}.png`,
      fullPage: true,
    });

  await page.goto('./');
  await page.reload();
  await page.getByRole('button', { name: 'Betriebstag fortsetzen' }).click();
  await expect(page.locator('.history__item', { hasText: 'Aufstellung auf' })).toContainText(
    'Aufstellung auf „Testbahnhof“ bestätigt',
  );
  // Der Weg zu den Szenarien erscheint nur ohne offenen Betriebstag.
  await expect(page.getByRole('button', { name: 'Zu den Szenarien' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Betriebstag beenden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Beenden' }).click();
  await expect(page.getByText('Kein Betriebstag offen')).toBeVisible();
  await expect(page.getByText('Frühere Betriebstage')).toBeVisible();
  await page.getByRole('button', { name: 'Zu den Szenarien' }).click();
  await expect(page.getByRole('heading', { name: 'Szenarien', level: 1 })).toBeVisible();
  await page.goBack();

  // Der Endzustand ist der Zustand der Anlage: der nächste Betriebstag beginnt damit.
  await page.goto('./');
  await page.getByRole('button', { name: 'Neuen Betriebstag starten' }).click();
  await page.getByRole('button', { name: /Testbahnhof.*Aufgestellt: 1 Lok, 3 Wagen/ }).click();
  await expect(page.getByText('1 Lok, 3 Wagen aufgestellt')).toBeVisible();
  await page.getByRole('button', { name: 'Alle Positionen leeren' }).click();
  await expect(page.getByText('0 Loks, 0 Wagen aufgestellt')).toBeVisible();
  await page.getByRole('button', { name: 'Als aktuellen Zustand speichern' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ja, steht so auf der Anlage' })
    .click();
  await page.getByRole('button', { name: 'Andere Anlage' }).click();
  await expect(
    page.getByRole('button', { name: /Testbahnhof.*Noch nichts aufgestellt/ }),
  ).toBeVisible();
});
