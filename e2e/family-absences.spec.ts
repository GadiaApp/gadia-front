import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  guardianOfAbsentPupilOf,
  setUpSecondStep,
  signIn,
  signOut,
  teacherAtWork,
  test,
} from './school';

const NAMES = ['computer', 'phone', 'firefox', 'webkit'];

/** After the teachers of the tests about absences */
const FIRST_RANK = 32;
const QUESTION = 'Pouvez-vous envoyer le bulletin de retard du train ?';

async function noteFirstAbsent(page: Page, login: string) {
  await page.goto('/appel');
  await signIn(page, login);
  const first = page.locator('ae-roll-call-row').first();
  await first.getByRole('radio', { name: 'Absent' }).press('Space');
  await expect(page.getByText('1 absent').first()).toBeVisible();
  await page.getByRole('button', { name: 'Terminer l’appel' }).last().click();
  const sheet = page.getByRole('dialog');
  const done = page.getByText('Appel terminé');
  await expect(done.or(sheet)).toBeVisible();
  if (await sheet.isVisible())
    await sheet.getByRole('button', { name: 'Terminer l’appel' }).click();
  await expect(done).toBeVisible();
  await signOut(page);
}

test('lets a family explain an absence, and the school answer', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(240_000);
  const shoot = (name: string) =>
    page.screenshot({
      path: `.e2e/family-${name}-${project.name}.png`,
      fullPage: true,
    });
  const isWide = page.viewportSize()!.width >= 768;
  const rank = FIRST_RANK + NAMES.indexOf(project.name);
  const teacher = await activeLogin(request, teacherAtWork(rank));
  await noteFirstAbsent(page, teacher);
  const { login, pupil } = guardianOfAbsentPupilOf(teacher);

  const openDay = async () => {
    const staff = await activeLogin(request, 'louise.boyer');
    await page.goto('/absences');
    await signIn(page, staff);
    await setUpSecondStep(page);
    await page.goto('/absences');
  };
  const dialog = page.getByRole('dialog');
  await openDay();
  await expect(page.getByText(/que personne n’a annoncée/)).toBeVisible();
  if (isWide) {
    await page.getByRole('button', { name: 'Les choisir' }).click();
    await page.getByRole('button', { name: 'Prévenir les familles' }).click();
  } else await page.getByRole('button', { name: 'Prévenir' }).click();
  await expect(dialog.getByText(/ce message/).first()).toBeVisible();
  await checkScreen(page);
  await shoot('notice');
  await dialog.getByRole('button', { name: 'Envoyer le message' }).click();
  await expect(page.getByText(/Message envoyé à/)).toBeVisible();
  await signOut(page);

  await activeLogin(request, login);
  await page.goto('/mes-absences');
  await signIn(page, login);
  await expect(
    page.getByText('Une réponse est attendue').first(),
  ).toBeVisible();
  await checkScreen(page);
  await shoot('list');
  await page
    .getByRole('button', { name: 'Justifier cette absence' })
    .first()
    .click();
  await page.getByRole('radio', { name: 'Autre raison' }).press('Space');
  await checkScreen(page);
  await shoot('reason');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeDisabled();
  await page.getByLabel('Une phrase suffit').fill('Le train est resté bloqué.');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'train.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  await checkScreen(page);
  await shoot('document');
  await page.getByRole('button', { name: 'Envoyer à l’établissement' }).click();
  await expect(page.getByText('Justificatif envoyé.')).toBeVisible();
  await expect(page.getByText('Envoyée', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Annoncer une absence' }).click();
  await page.getByLabel('Pourquoi').selectOption('other');
  await page.getByLabel('Précisez').fill('Rendez-vous');
  await checkScreen(page);
  await shoot('announce');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Absences' })).toBeVisible();
  await signOut(page);

  await openDay();
  await page
    .getByRole('button', { name: /^Ouvrir l’absence/ })
    .last()
    .click();
  await expect(dialog.getByText('Le train est resté bloqué.')).toBeVisible();
  await dialog
    .getByRole('radio', { name: 'On lui demande un complément' })
    .press('Space');
  await dialog.getByLabel('Question à la famille').fill(QUESTION);
  await checkScreen(page);
  await shoot('question');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toBeHidden();
  await signOut(page);

  await page.goto('/mes-absences');
  await signIn(page, login);
  await expect(page.getByText(QUESTION)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Répondre' })).toBeVisible();
  await signOut(page);

  await activeLogin(request, pupil);
  await page.goto('/mes-absences');
  await signIn(page, pupil);
  await expect(
    page.getByRole('heading', { name: 'Mes absences' }),
  ).toBeVisible();
  await expect(
    page.getByText('L’établissement attend une précision.'),
  ).toBeVisible();
  await expect(page.getByText(QUESTION)).toBeHidden();
  await checkScreen(page);
  await shoot('pupil');
});
