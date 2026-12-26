import {
  activeLogin,
  checkScreen,
  expect,
  loginOf,
  setUpSecondStep,
  signIn,
  test,
} from './school';

test('lets a supervisor call a family, and nothing else', async ({
  page,
  request,
}) => {
  const dialog = page.getByRole('dialog');
  await page.goto('/classes');
  await signIn(page, await activeLogin(request, loginOf('Supervisor')));
  await setUpSecondStep(page);
  await page.getByRole('link', { name: /2de C/ }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2de C');
  await expect(
    page.getByRole('button', { name: 'Inscrire des élèves' }),
  ).toHaveCount(0);
  const pupil = page
    .getByRole('button', { name: /, joindre les responsables$/ })
    .first();
  await pupil.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('gadia-pupil-contacts')).toHaveCount(0);
  await expect(pupil).toBeFocused();
  await pupil.press('Enter');
  await expect(dialog.getByRole('link').first()).toHaveAttribute(
    'href',
    /^(tel|mailto):/,
  );
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/supervisor-${test.info().project.name}.png`,
  });

  await page.goto('/personnes');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Accès refusé',
  );
});
