import { readFile } from 'node:fs/promises';

import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

test('exports a class for a spreadsheet, and tells it in the log', async ({
  page,
  request,
}) => {
  const dialog = page.getByRole('dialog');
  await page.goto('/classes');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.getByRole('link', { name: /2de C/ }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2de C');
  await page.getByRole('button', { name: 'Exporter' }).click();
  await dialog.getByRole('checkbox', { name: /Téléphone/ }).press('Space');
  await expect(dialog.getByText('Données personnelles')).toBeVisible();
  await checkScreen(page);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Télécharger' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^2de-C-\d{4}-\d\d-\d\d\.csv$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toMatch(/^\uFEFF"Nom";"Prénom";/);
  expect(content).toContain('"Téléphone";"E-mail";"Adresse"');
  await expect(dialog).toBeHidden();

  await page.goto('/journal?onglet=consultations');
  await expect(
    page
      .getByText(/a exporté les coordonnées des élèves de 2de C \(\d+ lignes\)/)
      .first(),
  ).toBeVisible();
});
