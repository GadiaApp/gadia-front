import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

/** The year stays from one test to another: only the first one creates it */
async function openNextYear(page: Page) {
  const isPrepared = page.getByText('Comptes jamais activés');
  const create = page.getByRole('button', { name: /^Créer l’année 20/ });
  await expect(isPrepared.or(create)).toBeVisible();
  await checkScreen(page);
  if (await create.isVisible()) {
    await create.click();
    await expect(
      page.getByText(/classes et groupes et \d+ enseignements recopiés/),
    ).toBeVisible();
  }
  await expect(
    page.getByRole('heading', { name: /^Préparer 20/, level: 1 }),
  ).toBeVisible();
  await expect(isPrepared).toBeVisible();
}

test('prepares the next year and places a pupil', async ({ page, request }) => {
  await page.goto('/annee/preparer');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await openNextYear(page);
  await checkScreen(page);

  await page.getByRole('link', { name: 'Placer des élèves' }).click();
  await expect(
    page.getByRole('button', { name: 'Placer les élèves' }),
  ).toBeDisabled();
  await checkScreen(page);
  await page
    .getByRole('region', { name: 'Élèves à placer' })
    .locator('tbody tr, li')
    .filter({ hasText: 'À placer' })
    .first()
    .getByRole('checkbox')
    .press('Space');
  await page.getByLabel('Leur classe de la rentrée').selectOption({ index: 1 });
  await expect(page.getByText(/^Effectif de la/)).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: /^Placer 1 élève en/ }).click();
  await expect(page.getByText(/^1 élève en .* à la rentrée\./)).toBeVisible();
  await expect(page.getByText('Aucun élève coché')).toBeVisible();
});

test('makes the groups of what the pupils chose', async ({ page, request }) => {
  await page.goto('/annee/preparer');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await openNextYear(page);
  await page.getByRole('link', { name: 'Voir les vœux' }).click();
  const pages = page.getByRole('navigation', {
    name: 'Préparer les groupes et les classes',
  });
  await expect(pages).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Tous, [1-9]/ }),
  ).toBeVisible();
  await checkScreen(page);
  if (page.viewportSize()!.width < 768) {
    await expect(
      page.getByText('Les vœux se modifient sur un écran plus large.'),
    ).toBeVisible();
    return;
  }

  const boxes = page.locator('tbody').getByRole('checkbox');
  for (const index of [0, 1, 2]) await boxes.nth(index).press('Space');
  await expect(page.getByText('3 élèves cochés')).toBeVisible();
  const give = page.getByRole('button', {
    name: 'Donner ces spécialités à 3 élèves',
  });
  const tiles = page.getByRole('group', { name: 'Leurs spécialités' });
  for (const count of [1, 2, 3]) {
    await page
      .getByLabel('Ajouter une autre matière')
      .selectOption({ index: 1 });
    await expect(tiles.locator('[aria-pressed="true"]')).toHaveCount(count);
  }
  await checkScreen(page);
  await give.click();
  await expect(page.getByText('Vœux enregistrés pour 3 élèves.')).toBeVisible();

  await pages.getByRole('link', { name: 'Réglages des groupes' }).click();
  await expect(page.getByText('Tout est réglé')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Proposer des groupes' }).click();
  await expect(page.getByText('Tout le monde a une place.')).toBeVisible();
  await checkScreen(page);

  const group = page
    .getByRole('region', { name: 'Groupes par bloc' })
    .getByRole('button')
    .first();
  await group.click();
  await expect(
    page.getByRole('list', { name: 'Élèves du groupe' }).getByRole('listitem'),
  ).toHaveCount(3);
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(group).toBeFocused();

  await page.getByRole('button', { name: 'Créer les groupes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Créer les groupes ?' });
  await expect(dialog.getByText('3 élèves inscrits.')).toBeVisible();
  await checkScreen(page);
  await dialog.getByRole('button', { name: 'Créer les groupes' }).click();
  await expect(
    page.getByText('3 groupes créés pour la rentrée.'),
  ).toBeVisible();
});
