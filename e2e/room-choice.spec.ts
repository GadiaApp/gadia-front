import {
  activeLogin,
  checkScreen,
  expect,
  leaveRoomToChoose,
  signIn,
  test,
} from './school';

const DAY = '2027-01-12';
const LAST = '2027-01-26';

test('lets a teacher choose the room of a lesson, until a day', async ({
  page,
  request,
}) => {
  leaveRoomToChoose('claire.martin', DAY);
  await page.goto(`/emploi-du-temps?jour=${DAY}`);
  await signIn(page, await activeLogin(request, 'claire.martin'));
  await page.getByText('À choisir').first().click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByText(/Salle à choisir/)).toBeVisible();
  await checkScreen(page);
  await panel.getByRole('button', { name: 'Choisir la salle' }).click();
  await panel.getByRole('radio').first().press('Space');
  await panel.getByText('Jusqu’à une date').click();
  await panel.getByLabel('Dernier jour').fill(LAST);
  await checkScreen(page);
  await panel.getByRole('button', { name: 'Enregistrer la salle' }).click();
  await expect(page.getByText(/^Le cours a lieu ici/).first()).toBeVisible();
  await expect(panel.getByText(/Salle à choisir/)).toBeHidden();
  await expect(panel.getByText('Salle changée')).toBeHidden();
  await expect(
    panel.getByRole('button', { name: 'Changer de salle' }),
  ).toBeVisible();
  await page.goto(`/emploi-du-temps?jour=${LAST}`);
  await expect(
    page.locator('main ae-schedule-week, main ae-lesson-row').first(),
  ).toBeVisible();
  await expect(page.getByText('À choisir')).toHaveCount(0);
});
