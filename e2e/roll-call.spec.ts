import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  signIn,
  teacherAtWork,
  test,
} from './school';

const RANKS = ['computer', 'phone', 'firefox', 'webkit'];

/** After the teachers of the tests about the families */
const WRITING_RANK = 36;

/** Time that a teacher has for a class where two pupils are away */
const FAST_ENOUGH = 30_000;

const rowOf = (page: Page, index: number) =>
  page.locator('ae-roll-call-row').nth(index);

const optionOf = (page: Page, index: number, name: string) =>
  rowOf(page, index).getByRole('radio', { name });

const finish = (page: Page) =>
  page.getByRole('button', { name: 'Terminer l’appel' }).last().click();

test('calls the roll of a class, and corrects it', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(120_000);
  const login = await activeLogin(
    request,
    teacherAtWork(RANKS.indexOf(project.name)),
  );
  await page.goto('/appel?vue=jour');
  await signIn(page, login);
  await expect(page.getByRole('heading', { name: 'Maintenant' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Appels à terminer' }),
  ).toBeVisible();
  await checkScreen(page);

  await page.getByRole('link', { name: /^Faire l’appel de/ }).click();
  await expect(rowOf(page, 0)).toBeVisible();
  await checkScreen(page);
  await optionOf(page, 0, 'Absent').press('Space');
  await expect(page.getByText(/ : absent\.$/)).toBeVisible();
  await finish(page);
  await expect(page.getByText('Appel terminé')).toBeVisible();
  await expect(page.getByText('Absence', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Annuler' })).toBeHidden();
  await checkScreen(page);

  const start = Date.now();
  await page.goto('/appel');
  await expect(page).toHaveURL(/\/appel\/.+/);
  await expect(page.getByText(/Manquait au cours de/)).toBeVisible();
  await optionOf(page, 2, 'Retard').press('Space');
  await expect(page.getByText('Aucun absent, aucun retard')).toBeHidden();
  await finish(page);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Cet élève est-il là ?')).toBeVisible();
  await sheet.getByRole('radio', { name: 'Absent' }).press('Space');
  await sheet.getByRole('button', { name: 'Terminer l’appel' }).click();
  await expect(page.getByText('Appel terminé')).toBeVisible();
  expect(Date.now() - start).toBeLessThan(FAST_ENOUGH);
  await expect(page.getByText(/dont 1 en retard/)).toBeVisible();

  await page.getByRole('button', { name: 'Corriger l’appel' }).click();
  await expect(page.getByText('Rien n’a changé')).toBeVisible();
  await optionOf(page, 3, 'Absent').press('Space');
  await expect(page.getByText(/1 correction à enregistrer/)).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Appel terminé')).toBeVisible();
  await expect(page.getByText('Absence', { exact: true })).toHaveCount(2);
});

test('writes to the family of a pupil without leaving the roll call', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(120_000);
  const rank = WRITING_RANK + RANKS.indexOf(project.name);
  const login = await activeLogin(request, teacherAtWork(rank));
  await page.goto('/appel');
  await signIn(page, login);
  await expect(rowOf(page, 1)).toBeVisible();
  await optionOf(page, 0, 'Absent').press('Space');
  const row = rowOf(page, 1);
  const openSheet = () =>
    row
      .locator('button.ae-rollcall__who')
      .or(row.getByRole('button', { name: /, / }))
      .click();
  const dialog = page.getByRole('dialog');
  await openSheet();
  await checkScreen(page);
  await dialog.getByRole('button', { name: 'Écrire dans le carnet' }).click();
  await dialog.getByLabel('Message').fill('Matériel oublié');
  await checkScreen(page);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText(/^Mot écrit pour/)).toBeVisible();
  await expect(optionOf(page, 0, 'Absent')).toBeChecked();
  await openSheet();
  await dialog.getByRole('button', { name: 'Donner une punition' }).click();
  await expect(dialog.getByLabel('Motif')).toBeVisible();
});

test('notes a pupil who goes out, and comes back', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(120_000);
  const login = await activeLogin(
    request,
    teacherAtWork(RANKS.length + RANKS.indexOf(project.name)),
  );
  await page.goto('/appel');
  await signIn(page, login);
  await expect(rowOf(page, 1)).toBeVisible();
  const row = rowOf(page, 1);
  await row
    .locator('button.ae-rollcall__who')
    .or(row.getByRole('button', { name: /, / }))
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByText('Infirmerie').click();
  await sheet.getByRole('button', { name: 'Une minute plus tôt' }).click();
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Noter la sortie' }).click();
  await expect(row.getByText(/Infirmerie depuis/)).toBeVisible();
  await checkScreen(page);
  await row.getByRole('button', { name: /^Noter le retour/ }).click();
  await expect(row.getByText(/Infirmerie, de/)).toBeVisible();

  await page.getByRole('link', { name: 'Mes cours du jour' }).click();
  await page.getByRole('link', { name: /^Faire l’appel$/ }).click();
  await expect(row.getByText(/Infirmerie, de/)).toBeVisible();
});
