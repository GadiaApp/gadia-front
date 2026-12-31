import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

/** A Tuesday when the fictional school is open */
const DAY = '2027-01-12';

test('shows the lessons of a pupil, then those of the next day', async ({
  page,
  request,
  viewport,
}) => {
  await page.goto(`/emploi-du-temps?jour=${DAY}`);
  await signIn(page, await activeLogin(request, 'lea.martin'));
  const lessons = page.locator('main ae-schedule-week, main ae-lesson-row');
  await expect(lessons.first()).toBeVisible();
  await checkScreen(page);
  if (viewport!.width < 768) {
    await expect(
      page.getByRole('heading', { name: 'Mardi 12 janvier', level: 1 }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Jour suivant' }).click();
    await expect(
      page.getByRole('heading', { name: 'Mercredi 13 janvier', level: 1 }),
    ).toBeVisible();
  } else {
    await expect(
      page.getByRole('heading', { name: 'Mon emploi du temps', level: 1 }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Semaine suivante' }).click();
    await expect(page.getByText(/du 18 au 22 janvier/).first()).toBeVisible();
  }
});

test('gives the lessons to a calendar, until the address is removed', async ({
  page,
  request,
}) => {
  await page.goto('/emploi-du-temps');
  await signIn(page, await activeLogin(request, 'lea.martin'));
  await page.getByRole('button', { name: 'Dans mon agenda' }).click();
  const panel = page.getByRole('dialog', { name: 'Dans mon agenda' });
  await panel.getByRole('button', { name: /^Créer/ }).click();
  const field = panel.getByRole('textbox', { name: /^Adresse à donner/ });
  const address = await field.inputValue();
  await checkScreen(page);
  const calendar = await request.get(address);
  expect(calendar.headers()['content-type']).toContain('text/calendar');
  expect((await calendar.text()).split('BEGIN:VEVENT').length).toBeGreaterThan(
    20,
  );
  await panel.getByRole('button', { name: 'Supprimer l’adresse' }).click();
  await expect(
    panel.getByRole('button', { name: 'Créer l’adresse' }),
  ).toBeVisible();
  expect((await request.get(address)).status()).toBe(404);
});

test('lets a parent who teaches choose whose lessons to see', async ({
  page,
  request,
}) => {
  await page.goto(`/emploi-du-temps?jour=${DAY}`);
  await signIn(page, await activeLogin(request, 'claire.martin'));
  const people = page.getByRole('group', {
    name: 'Choisir un emploi du temps',
  });
  await expect(people.getByRole('button')).toHaveCount(3);
  await checkScreen(page);
  await people.getByRole('button', { name: /Léa/ }).click();
  await expect(page).toHaveURL(/pour=/);
  await expect(
    page.locator('main ae-schedule-week, main ae-lesson-row').first(),
  ).toBeVisible();
});

test('shows the whole school, who is free, and a sheet to print', async ({
  page,
  request,
}, info) => {
  test.slow();
  await page.goto(`/emploi-du-temps/ensemble?jour=${DAY}`);
  await signIn(page, await activeLogin(request, 'karim.picard'));
  await setUpSecondStep(page);
  const table = page.getByRole('region', { name: /^Vue d’ensemble/ });
  await expect(table).toBeVisible();
  await checkScreen(page);
  await page.getByLabel('Libre à', { exact: true }).selectOption({ index: 2 });
  await expect(page.getByText(/libres? à /).first()).toBeVisible();
  await page.getByText('Voir seulement les libres').click();
  await checkScreen(page);

  await page.goto(`/emploi-du-temps/ensemble?jour=${DAY}`);
  await page.emulateMedia({ media: 'print', colorScheme: 'light' });
  await expect(page.locator('ae-overview-sheet')).toBeVisible();
  await expect(page.locator('ae-overview-table')).toBeHidden();
  if (info.project.name === 'computer') {
    const pdf = await page.pdf({ preferCSSPageSize: true });
    await info.attach('overview.pdf', { body: pdf });
  }
  await page.emulateMedia({ media: 'screen' });

  await page.getByText('Semaine', { exact: true }).click();
  await expect(
    page.getByText(/^Semaine .*du 11 au 15 janvier/).first(),
  ).toBeVisible();
  await checkScreen(page);
  await table.getByRole('button').first().click();
  await expect(page).toHaveURL(/emploi-du-temps\/classes\//);
  await expect(
    page.locator('main ae-schedule-week, main ae-lesson-row').first(),
  ).toBeVisible();
  await checkScreen(page);
  await page.emulateMedia({ media: 'print', colorScheme: 'light' });
  await expect(page.locator('ae-print-sheet ae-schedule-week')).toBeVisible();
  if (info.project.name === 'computer') {
    const pdf = await page.pdf({ preferCSSPageSize: true });
    await info.attach('class.pdf', { body: pdf });
  }
});
