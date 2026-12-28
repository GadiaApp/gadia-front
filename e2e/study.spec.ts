import {
  activeLogin,
  checkScreen,
  expect,
  pastSchoolDay,
  setUpSecondStep,
  signIn,
  signOut,
  test,
} from './school';

const NAMES = ['computer', 'phone', 'firefox', 'webkit'];

test('writes the permissions, calls a study period and looks at the gate', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(180_000);
  const isWide = page.viewportSize()!.width >= 768;
  await page.goto('/absences/regimes');
  await signIn(page, await activeLogin(request, 'louise.boyer'));
  await setUpSecondStep(page);
  await page.goto('/absences/regimes');
  await page.getByLabel('Classe').selectOption({ label: '2de B' });
  const drawer = page.getByRole('dialog');
  if (isWide) {
    const boxes = page.getByRole('region', { name: 'Élèves' });
    await boxes.getByRole('checkbox').nth(1).press('Space');
    await boxes.getByRole('checkbox').nth(2).press('Space');
    await checkScreen(page);
    await page.screenshot({ path: `.e2e/study-rules-${project.name}.png` });
    await page.getByRole('button', { name: 'Changer ensemble' }).click();
  } else {
    await page
      .getByRole('button', { name: /^Modifier/ })
      .first()
      .click();
  }
  await drawer.getByRole('radio', { name: 'Externe' }).press('Space');
  await drawer.getByRole('radio', { name: /trous habituels/ }).press('Space');
  await checkScreen(page);
  await page.screenshot({ path: `.e2e/study-drawer-${project.name}.png` });
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Externe').first()).toBeVisible();

  const day = pastSchoolDay(1 + NAMES.indexOf(project.name));
  await page.goto(`/permanence?jour=${day}`);
  const hours = page.getByRole('list', { name: 'Heures du jour' });
  await expect(hours).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/study-day-${project.name}.png`,
    fullPage: true,
  });
  const busy = hours
    .getByRole('listitem')
    .filter({ hasText: /élèves? attendus?/ });
  await busy.first().getByRole('link', { name: 'Permanence' }).click();
  await page.getByRole('radio', { name: 'Absent' }).first().press('Space');
  await page.getByLabel('Chercher un élève à ajouter').fill('martin');
  const add = page.getByRole('button', { name: /^Ajouter / }).first();
  await add.click();
  await expect(page.getByText('Pas attendu ici')).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/study-call-${project.name}.png`,
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Terminer l’appel' }).click();
  await expect(hours).toBeVisible();
  await expect(hours.getByText(/Permanence : .*1\sabsent/)).toBeVisible();

  await signOut(page);
  await page.goto('/sorties');
  await signIn(page, await activeLogin(request, 'juliette.morel'));
  await setUpSecondStep(page);
  await page.goto('/sorties');
  await page.getByLabel('Chercher un élève').fill('martin');
  await expect(
    page
      .getByRole('list', { name: 'Élèves trouvés' })
      .getByRole('listitem')
      .first(),
  ).toContainText(/Peut sortir|Doit rester|Demandez à la vie scolaire/);
  await checkScreen(page);
  await page.screenshot({ path: `.e2e/study-gate-${project.name}.png` });
});
