import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

test('notes a late arrival that a family told by telephone', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(120_000);
  await page.goto('/absences');
  await signIn(page, await activeLogin(request, 'louise.boyer'));
  await setUpSecondStep(page);
  await page.goto('/absences');
  await page.getByRole('button', { name: 'Annoncer une absence' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Chercher un élève').fill('martin');
  await drawer
    .getByRole('button', { name: /^Choisir Paul Martin,/ })
    .first()
    .click();
  await drawer.getByRole('radio', { name: 'Arrive en retard' }).press('Space');
  await drawer.getByLabel('Jour', { exact: true }).fill('2027-01-05');
  await expect(
    drawer.getByRole('button', { name: 'Enregistrer' }),
  ).toBeDisabled();
  await drawer.getByLabel('Arrive à').fill('09:30');
  await drawer.getByLabel('Note, facultative').fill('Rendez-vous médical.');
  await checkScreen(page);
  await page.screenshot({ path: `.e2e/announce-drawer-${project.name}.png` });
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(drawer).toBeHidden();
  await expect(
    page.getByText('Annonce enregistrée pour Paul Martin.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Annoncer une absence' }).click();
  await drawer.getByLabel('Chercher un élève').fill('martin');
  await drawer
    .getByRole('button', { name: /^Choisir Paul Martin,/ })
    .first()
    .click();
  await drawer.getByRole('link', { name: 'Voir ses absences' }).click();
  await expect(page).toHaveURL(/\/absences\/eleves\//);
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Rendez-vous médical.')).toBeVisible();
  await expect(page.getByText('Noté par l’établissement')).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/announce-pupil-${project.name}.png`,
    fullPage: true,
  });
  await page.getByRole('button', { name: /^Retirer l’annonce/ }).click();
  await expect(page.getByText('Rendez-vous médical.')).toBeHidden();
});
