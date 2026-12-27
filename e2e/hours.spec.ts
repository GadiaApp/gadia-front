import {
  activeLogin,
  checkScreen,
  expect,
  loginOf,
  setUpSecondStep,
  signIn,
  test,
} from './school';

test('changes the hours of a day and the letter of a week', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/emploi-du-temps/horaires');
  await signIn(page, await activeLogin(request, loginOf('Management')));
  await setUpSecondStep(page);
  await page.goto('/emploi-du-temps/horaires');
  const save = page.getByRole('button', { name: 'Enregistrer les horaires' });
  await expect(save).toBeDisabled();
  await checkScreen(page);

  await page.getByRole('button', { name: /^Mercredi/ }).click();
  const closed = page.getByRole('checkbox', { name: 'Fermer l’après-midi' });
  await expect(closed).toBeChecked();
  const ends = page.getByLabel(/^Fin, ligne/);
  const count = await ends.count();
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  await expect(ends).toHaveCount(count + 1);
  await ends.last().fill('07:00');
  await expect(
    page.getByText('La fin doit être après le début.'),
  ).toBeVisible();
  await expect(page.getByText('À corriger : mercredi.')).toBeVisible();
  await expect(save).toBeDisabled();
  await checkScreen(page);
  await page
    .getByRole('button', { name: `Retirer ligne ${count + 1}` })
    .click();
  await expect(ends).toHaveCount(count);
  await expect(save).toBeDisabled();

  const label = page.getByText('Fermer l’après-midi');
  await label.click();
  await expect(closed).not.toBeChecked();
  await expect(ends).not.toHaveCount(count);
  await save.click();
  await expect(page.getByText('Horaires enregistrés.')).toBeVisible();
  await page.getByRole('button', { name: /^Mercredi/ }).click();
  await label.click();
  await expect(closed).toBeChecked();
  await expect(ends).toHaveCount(count);
  await save.click();
  await expect(save).toBeDisabled();

  await page.getByRole('tab', { name: 'Semaines A et B' }).click();
  const weeks = page.getByRole('button', { name: /^Semaine du/ });
  await expect(weeks.first()).toBeVisible();
  await checkScreen(page);
  const before = await weeks.first().innerText();
  await weeks.first().click();
  await expect(weeks.first()).not.toHaveText(before);
  await page.getByRole('button', { name: 'Reprendre l’alternance' }).click();
  await expect(
    page.getByRole('button', { name: 'Enregistrer les semaines' }),
  ).toBeDisabled();
});

test('warns before a change takes lessons off the hours', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/emploi-du-temps/horaires');
  await signIn(page, await activeLogin(request, loginOf('Management')));
  await setUpSecondStep(page);
  await page.goto('/emploi-du-temps/horaires');
  const start = page.getByLabel('Début, ligne 1', { exact: true });
  const hour = await start.inputValue();
  await start.fill('07:45');
  await page.getByRole('button', { name: 'Enregistrer les horaires' }).click();
  await expect(page.getByText(/ne tombent? plus sur un horaire/)).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Annuler le changement' }).click();
  await expect(start).toHaveValue(hour);
});
