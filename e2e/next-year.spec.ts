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
  test.slow();
  await page.goto('/annee/preparer');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await openNextYear(page);
  await page
    .getByRole('link', { name: 'Voir les vœux et les options' })
    .click();
  const pages = page.getByRole('navigation', {
    name: 'Préparer les groupes et les classes',
  });
  await expect(pages).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Tous, [1-9]/ })).toBeChecked();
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
  const change = page.getByRole('button', { name: /^Changer .* de groupe$/ });
  await change.first().press('Enter');
  await expect(
    page.getByRole('dialog').getByRole('heading', { level: 2 }),
  ).toBeFocused();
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

test('says which pupils to keep apart', async ({ page, request }) => {
  await page.goto('/annee/preparer');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await openNextYear(page);
  await page.getByRole('link', { name: 'Préparer les classes' }).click();
  const pages = page.getByRole('navigation', {
    name: 'Préparer les groupes et les classes',
  });
  await pages.getByRole('link', { name: 'Séparer et réunir' }).click();
  const form = page.getByRole('region', { name: 'Ajouter une demande' });
  await expect(form).toBeVisible();
  for (const label of ['Premier élève', 'Second élève']) {
    await form.getByLabel(label, { exact: true }).fill('ma');
    await form
      .getByRole('list', { name: `Résultats, ${label}` })
      .getByRole('button')
      .first()
      .click();
  }
  await form.getByText('Éviter de mettre ensemble').click();
  await form.getByLabel('Motif, facultatif').fill('Ils bavardent.');
  await checkScreen(page);
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText('Demande ajoutée.')).toBeVisible();
  await expect(page.getByText('Ils bavardent.')).toBeVisible();
  await page
    .getByRole('button', { name: /^Supprimer la demande pour/ })
    .click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByText('Demande supprimée.')).toBeVisible();
});

test('shares out the pupils between the classes', async ({ page, request }) => {
  test.slow();
  await page.goto('/annee/preparer');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await openNextYear(page);
  await page.getByRole('link', { name: 'Préparer les classes' }).click();
  const propose = page.getByRole('button', { name: 'Proposer des classes' });
  await expect(propose).toBeVisible();
  const criteria = page.getByRole('list', { name: 'Critères' });
  await criteria.getByText('Ancienne classe').click();
  await criteria.getByText('Regrouper').click();
  await checkScreen(page);
  await propose.click();
  const classes = page.getByRole('region', { name: 'Classes', exact: true });
  await expect(classes.getByRole('article').first()).toBeVisible();
  await expect(page.getByText('Regroupé au dernier calcul')).toBeVisible();
  await checkScreen(page);
  await classes
    .getByRole('button', { name: /^Ouvrir/ })
    .first()
    .click();
  const members = page.getByRole('list', { name: 'Élèves de la classe' });
  const keep = members.getByRole('button', { name: /^Garder ici : / }).first();
  await keep.click();
  await expect(keep).toHaveAttribute('aria-pressed', 'true');
  await checkScreen(page);
  await members
    .getByRole('button', { name: /^Déplacer/ })
    .first()
    .click();
  await expect(
    page.getByRole('radiogroup', { name: 'Classes possibles' }),
  ).toBeVisible();
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('radiogroup', { name: 'Classes possibles' }),
  ).toBeHidden();
  await page.getByRole('button', { name: 'Appliquer', exact: true }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Appliquer cette proposition ?',
  });
  await expect(dialog.getByText(/ont une classe\.$/)).toBeVisible();
  await checkScreen(page);
  await dialog.getByRole('button', { name: 'Pas maintenant' }).click();
});

test('empties the next year, then copies the classes again', async ({
  page,
  request,
}) => {
  await page.goto('/annee/preparer');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await openNextYear(page);
  await page.getByRole('button', { name: 'Repartir de zéro' }).click();
  const dialog = page.getByRole('dialog', { name: /^Repartir de zéro pour/ });
  await expect(
    dialog.getByRole('checkbox', { name: /^Garder les vœux/ }),
  ).toBeChecked();
  await checkScreen(page);
  await dialog.getByRole('button', { name: 'Repartir de zéro' }).click();
  await expect(
    page.getByText(/effacés\. Vous repartez de zéro\./),
  ).toBeVisible();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /^Recopier ce qui manque/ }).click();
  const copy = page.getByRole('dialog', { name: /^Recopier depuis/ });
  await copy
    .getByRole('checkbox', { name: /^Aussi les groupes/ })
    .press('Space');
  await checkScreen(page);
  await copy.getByRole('button', { name: 'Recopier' }).click();
  await expect(
    page.getByText(/classes et groupes et \d+ enseignements recopiés/),
  ).toBeVisible();
});
