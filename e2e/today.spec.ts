import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

/** Tuesdays when the fictional school is open: one for each screen, so that they do not meet */
const DAYS: Record<string, string> = {
  computer: '2027-05-18',
  phone: '2027-05-25',
  firefox: '2027-06-01',
  webkit: '2027-06-08',
};

/** A message stays while the pointer is on it, and can cover a button of the page */
async function letMessagesLeave(page: Page) {
  await page.mouse.move(0, 0);
  await expect(page.locator('.ae-toast')).toHaveCount(0, { timeout: 15_000 });
}

/**
 * On a phone, a button stays at the bottom of the screen, above what is not at the end yet. It
 * covers nothing on a screen as tall as the page.
 */
async function checkWholePage(page: Page) {
  const size = page.viewportSize()!;
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  await page.setViewportSize({ ...size, height });
  await checkScreen(page);
  await page.setViewportSize(size);
}

test('settles the lessons of a teacher who is away', async ({
  page,
  request,
  viewport,
}, { project }) => {
  test.setTimeout(120_000);
  const address = `/emploi-du-temps/aujourd-hui?jour=${DAYS[project.name]}`;
  await page.goto(address);
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto(address);
  await expect(page.getByText('Rien à régler ce jour-là')).toBeVisible();
  await checkScreen(page);

  await page.getByRole('button', { name: 'Déclarer une absence' }).click();
  const drawer = page.getByRole('dialog');
  const teachers = drawer.getByLabel('Professeur', { exact: true });
  await expect(teachers.locator('option').nth(1)).toBeAttached();
  const count = await teachers.locator('option').count();
  const busy = drawer.getByText(/cours (sera|seront) à régler/);
  const known = drawer.getByText(/à régler|Aucun cours pendant/);
  for (let index = 1; index < count; index++) {
    await teachers.selectOption({ index });
    await expect(known).toBeVisible();
    if (await busy.isVisible()) break;
  }
  await expect(busy).toBeVisible();
  await checkScreen(page);
  await drawer.getByRole('button', { name: 'Déclarer l’absence' }).click();
  await expect(drawer).toBeHidden();
  const left = page.getByRole('heading', { name: /cours sans décision/ });
  await expect(left).toBeVisible();
  await checkScreen(page);

  if (viewport!.width >= 768) {
    await page.getByRole('button', { name: 'Remplacer' }).first().click();
    await expect(
      drawer
        .getByRole('radio')
        .or(drawer.getByText(/^Personne/))
        .first(),
    ).toBeVisible();
    await checkScreen(page);
    const rows = drawer
      .locator('label')
      .filter({ has: page.getByRole('radio') });
    await rows.first().click();
    await expect(drawer.getByRole('radio').first()).toBeChecked();
    await drawer.getByRole('button', { name: /^Faire remplacer par/ }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByText(/: remplacé par/).first()).toBeVisible();
  } else {
    await page
      .getByRole('button', { name: 'Annuler ce cours' })
      .first()
      .click();
    await checkScreen(page);
    await drawer.getByRole('button', { name: 'Annuler ce cours' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByText(/: annulé/).first()).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Déjà réglé' })).toBeVisible();
  await letMessagesLeave(page);
  await checkWholePage(page);

  await page
    .getByRole('button', { name: /^Revenir au cours normal/ })
    .first()
    .click();
  await drawer.getByRole('button', { name: 'Revenir au cours normal' }).click();
  await expect(page.getByRole('heading', { name: 'Déjà réglé' })).toBeHidden();
  await letMessagesLeave(page);
  await page.getByRole('button', { name: /^Retirer l’absence/ }).click();
  await drawer.getByRole('button', { name: 'Retirer l’absence' }).click();
  await expect(page.getByText('Rien à régler ce jour-là')).toBeVisible();
});

test('moves a lesson, and cancels those of a class that is out', async ({
  page,
  request,
  viewport,
}, { project }) => {
  test.skip(viewport!.width < 768, 'Only on a computer');
  test.setTimeout(120_000);
  const day = DAYS[project.name].replace(/\d\d$/, (text) =>
    String(Number(text) + 2).padStart(2, '0'),
  );
  const address = `/emploi-du-temps/aujourd-hui?jour=${day}`;
  await page.goto(address);
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto(address);

  await page.getByRole('button', { name: 'Une classe en sortie' }).click();
  const drawer = page.getByRole('dialog');
  const groups = drawer.getByLabel('Classe ou groupe');
  await expect(groups.locator('option').nth(1)).toBeAttached();
  await groups.selectOption({ index: 1 });
  await expect(drawer.getByText('Annulé').first()).toBeVisible();
  await checkScreen(page);
  await drawer.getByRole('button', { name: 'Noter la sortie' }).click();
  await expect(drawer).toBeHidden();
  await expect(
    page.getByText(/annulé, classe en sortie/).first(),
  ).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: /^Retirer la sortie/ }).click();
  await drawer.getByRole('button', { name: 'Retirer la sortie' }).click();
  await expect(page.getByText(/annulé, classe en sortie/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Déclarer une absence' }).click();
  const teachers = drawer.getByLabel('Professeur', { exact: true });
  await expect(teachers.locator('option').nth(1)).toBeAttached();
  const count = await teachers.locator('option').count();
  const busy = drawer.getByText(/cours (sera|seront) à régler/);
  for (let index = 1; index < count; index++) {
    await teachers.selectOption({ index });
    await expect(
      drawer.getByText(/à régler|Aucun cours pendant/),
    ).toBeVisible();
    if (await busy.isVisible()) break;
  }
  await drawer.getByRole('button', { name: 'Déclarer l’absence' }).click();
  await expect(drawer).toBeHidden();
  const others = page.getByRole('button', { name: 'Autres choix' });
  const places = drawer.getByLabel('Déplacer ce cours');
  await expect(others.first()).toBeVisible();
  for (const other of await others.all()) {
    await other.click();
    await expect(places).toBeVisible();
    if ((await places.locator('option').count()) > 1) break;
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
  await checkScreen(page);
  await places.selectOption({ index: 1 });
  const save = drawer.getByRole('button', { name: 'Enregistrer' });
  const rooms = drawer.getByLabel('Changer de salle');
  await expect(rooms.locator('option').nth(1)).toBeAttached();
  await rooms.selectOption({ index: 1 });
  await save.click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText(/déplacé/).first()).toBeVisible();
});

/** Wednesdays, for the same reason */
const OUTINGS: Record<string, string> = {
  computer: '2027-05-19',
  phone: '2027-05-26',
  firefox: '2027-06-02',
  webkit: '2027-06-09',
};

test('takes teachers along with a class that is out', async ({
  page,
  request,
  viewport,
}, { project }) => {
  test.skip(viewport!.width < 768, 'Only on a computer');
  test.setTimeout(120_000);
  const address = `/emploi-du-temps/aujourd-hui?jour=${OUTINGS[project.name]}`;
  await page.goto(address);
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto(address);
  await page.getByRole('button', { name: 'Une classe en sortie' }).click();
  const drawer = page.getByRole('dialog');
  const groups = drawer.getByLabel('Classe ou groupe');
  await expect(groups.locator('option').nth(1)).toBeAttached();
  await groups.selectOption({ index: 1 });
  const escorts = drawer.getByRole('list', { name: /^Accompagnateurs/ });
  const boxes = escorts.getByRole('checkbox');
  await boxes.nth(1).press('Space', { timeout: 15_000 });
  await boxes.nth(2).press('Space');
  await expect(drawer.getByText(/Annulé|Aucun cours/).first()).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: `.e2e/outing-${project.name}.png` });
  await drawer.getByRole('button', { name: 'Noter la sortie' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText(/^Avec .+ et /)).toBeVisible();
  await expect(page.getByText(/Sortie : /).first()).toBeVisible();
  await checkWholePage(page);
  await page.screenshot({
    path: `.e2e/outing-day-${project.name}.png`,
    fullPage: true,
  });
});
