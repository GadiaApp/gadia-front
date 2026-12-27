import {
  activeLogin,
  checkScreen,
  expect,
  loginOf,
  setUpSecondStep,
  signIn,
  test,
} from './school';

test('says who is not available, and what the school asks for', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/emploi-du-temps/contraintes');
  await signIn(page, await activeLogin(request, loginOf('Management')));
  await setUpSecondStep(page);
  await page.goto('/emploi-du-temps/contraintes');

  const grid = page.getByRole('group', { name: /^Indisponibilités de/ });
  await expect(grid).toBeVisible();
  await page.getByRole('button', { name: 'Tout le lundi' }).click();
  await expect(page.getByText('Tout est enregistré.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /exception/ })).toHaveText(
    /1 exception/,
  );
  await checkScreen(page);

  await page.getByText('Liste', { exact: true }).click();
  await page.getByLabel('Jour', { exact: true }).selectOption('Vendredi');
  await page.getByLabel('De', { exact: true }).fill('18:00');
  await page.getByLabel('À', { exact: true }).fill('19:00');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText('Vendredi, de 18 h à 19 h')).toBeVisible();
  await expect(page.getByText('Tout est enregistré.')).toBeVisible();
  await checkScreen(page);

  await page.getByRole('button', { name: 'Appliquer à plusieurs' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByText(/^Tout choisir/).click();
  await expect(panel.getByText(/professeurs vont changer/)).toBeVisible();
  await checkScreen(page);
  await panel.getByRole('button', { name: 'Annuler' }).click();

  await page.getByRole('tab', { name: 'Limites' }).click();
  const hours = 'Heures de cours par jour, au plus';
  const limit = page.getByRole('textbox', { name: hours });
  await limit.fill((await limit.inputValue()) === '7' ? '8' : '7');
  await page.getByRole('button', { name: 'Enregistrer les limites' }).click();
  await expect(page.getByText('Limites enregistrées.')).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une exception' }).click();
  await panel.getByRole('checkbox').nth(1).press('Space');
  await panel.getByLabel(hours, { exact: true }).selectOption('own');
  await panel.getByRole('textbox', { name: `Valeur : ${hours}` }).fill('5');
  await checkScreen(page);
  await panel.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByText(': 5 h par jour au plus')).toBeVisible();
  await checkScreen(page);

  await page.getByRole('tab', { name: 'Matières, repas et trajets' }).click();
  await page.getByText('Garder un temps pour le repas').click();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Repas et trajets enregistrés.')).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une règle' }).click();
  await panel.getByText('Mathématiques', { exact: true }).click();
  await checkScreen(page);
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByText('Une fois par jour au plus')).toBeVisible();
  await checkScreen(page);
});
