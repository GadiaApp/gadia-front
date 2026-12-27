import {
  activeLogin,
  checkScreen,
  expect,
  loginOf,
  setUpSecondStep,
  signIn,
  test,
} from './school';

/** Class of the demonstration school that still has a lesson to place */
const CLASS_TO_FINISH = '1re F';

test('prepares a version, places a lesson and publishes it', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(120_000);
  const name = `Version ${project.name}`;
  await page.goto('/emploi-du-temps/construire');
  await signIn(page, await activeLogin(request, loginOf('Management')));
  await setUpSecondStep(page);
  await page.goto('/emploi-du-temps/construire');

  await page.getByRole('button', { name: 'Versions' }).click();
  await checkScreen(page);
  await page.getByLabel('Nom').fill(name);
  await page.getByRole('button', { name: 'Créer ce brouillon' }).click();
  await expect(page.getByText(`${name}, enregistré`)).toBeVisible();
  const grid = page.getByRole('group', { name: /^Semaine de/ });
  await expect(grid.getByRole('button').first()).toBeVisible();
  await checkScreen(page);

  await page.getByLabel('Choisir : classe').selectOption(CLASS_TO_FINISH);
  await page.locator('.ae-toplace').first().click();
  await grid
    .getByRole('button', { name: /^Impossible/ })
    .first()
    .click();
  const accept = page.getByRole('button', { name: 'Placer quand même' });
  await expect(accept).toBeVisible();
  await checkScreen(page);
  await accept.click();
  await expect(page.getByText(/^Séance placée/)).toBeVisible();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByText('Annulé.')).toBeVisible();
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(page.getByText('Rétabli.')).toBeVisible();

  await page.getByRole('link', { name: 'Publier…' }).click();
  const publish = page.getByRole('button', { name: 'Publier', exact: true });
  await expect(publish).toBeDisabled();
  await checkScreen(page);
  await expect(page.getByText('1 séance ajoutée.')).toBeVisible();
  const conflicts = page.getByRole('button', { name: 'Accepter ce conflit' });
  for (let left = await conflicts.count(); left > 0; left--) {
    await conflicts.first().click();
    await expect(conflicts).toHaveCount(left - 1);
  }
  await page.getByText(/^Publier sans/).click();
  await publish.click();
  await expect(
    page.getByRole('heading', { name: `${name} est publiée` }),
  ).toBeVisible({ timeout: 30_000 });
  await checkScreen(page);
});

test('shares the hours of a course into lessons', async ({ page, request }) => {
  await page.goto('/emploi-du-temps/seances');
  await signIn(page, await activeLogin(request, loginOf('Management')));
  await setUpSecondStep(page);
  await page.goto('/emploi-du-temps/seances');
  const add = page.getByRole('button', { name: 'Ajouter une séance' });
  await expect(add).toBeVisible();
  await checkScreen(page);
  await add.click();
  await expect(page.getByText(/ de trop/)).toBeVisible();
  await page
    .getByRole('button', { name: /^Retirer la séance/ })
    .last()
    .click();
  await expect(page.locator('ae-hours-left')).toContainText('Tout est réparti');

  await page.getByRole('button', { name: 'Ajouter un lien' }).click();
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Appliquer à d’autres' }).click();
  await checkScreen(page);
});
