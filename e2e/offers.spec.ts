import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

/** Fridays when the fictional school is open: other days than those of the other journeys */
const DAYS: Record<string, string> = {
  computer: '2027-05-21',
  firefox: '2027-06-04',
};

/** "Hélène Faure" signs in as "helene.faure" */
const loginFrom = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '.');

test('offers a lesson, that a teacher takes on a phone', async ({
  page,
  request,
  browser,
  baseURL,
}, { project }) => {
  const day = DAYS[project.name];
  test.skip(!day, 'Lessons are replaced on a computer');
  test.setTimeout(180_000);
  await page.goto('/reglages');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  const setting = page.getByRole('switch', {
    name: 'Proposer les remplacements aux professeurs',
  });
  await expect(setting).toBeVisible();
  if (!(await setting.isChecked())) {
    await setting.press('Space');
    await expect(page.getByText('Réglage enregistré.')).toBeVisible();
  }

  await page.goto(`/emploi-du-temps/aujourd-hui?jour=${day}`);
  await page.getByRole('button', { name: 'Déclarer une absence' }).click();
  const drawer = page.getByRole('dialog');
  const teachers = drawer.getByLabel('Professeur', { exact: true });
  await expect(teachers.locator('option').nth(1)).toBeAttached();
  const busy = drawer.getByText(/cours (sera|seront) à régler/);
  const known = drawer.getByText(/à régler|Aucun cours pendant/);
  const count = await teachers.locator('option').count();
  for (let index = 1; index < count; index++) {
    await teachers.selectOption({ index });
    await expect(known).toBeVisible();
    if (!(await busy.isVisible())) continue;
    const answered = page.waitForResponse(
      (one) => one.request().method() === 'POST',
    );
    await drawer.getByRole('button', { name: 'Déclarer l’absence' }).click();
    if ((await answered).ok()) break;
  }
  await expect(drawer).toBeHidden();

  await page.getByRole('button', { name: 'Remplacer' }).first().click();
  await drawer.getByText('Proposer à plusieurs').click();
  const people = drawer.locator('.ae-check__label');
  const name = (await people.first().textContent())!.trim();
  await people.first().click();
  await people.nth(1).click();
  await checkScreen(page);
  await drawer
    .getByRole('button', { name: 'Proposer à 2 professeurs' })
    .click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText(`Proposé à`).first()).toContainText(name);
  await checkScreen(page);

  const login = await activeLogin(request, loginFrom(name));
  const phone = await (await browser.newContext({ baseURL })).newPage();
  await phone.setViewportSize({ width: 360, height: 740 });
  await phone.goto('/connexion');
  await signIn(phone, login);
  const take = phone.getByRole('button', { name: /^Je le prends/ });
  await expect(take).toBeVisible();
  await checkScreen(phone);
  await take.click();
  await expect(phone.getByText('Le cours est à vous.')).toBeVisible();
  await expect(take).toHaveCount(0);
  await phone.context().close();

  await page.reload();
  await expect(page.getByText(`Remplacé par ${name}`).first()).toBeVisible();

  await page.goto('/reglages');
  await expect(setting).toBeChecked();
  await setting.press('Space');
  await expect(page.getByText('Réglage enregistré.')).toBeVisible();
  await expect(setting).not.toBeChecked();
});
