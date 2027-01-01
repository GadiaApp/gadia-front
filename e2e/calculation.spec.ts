import { APIRequestContext, Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

const SOLVER = `http://127.0.0.1:${Number(process.env['E2E_PORT'] ?? 3399) - 2}`;

/** Thursdays when the fictional school is open: one for each screen, away from the other tests */
const DAYS: Record<string, string> = {
  computer: '2027-06-10',
  phone: '2027-06-17',
  firefox: '2027-06-24',
  webkit: '2027-06-03',
};

test.use({ actionTimeout: 10_000 });

const nextCalculation = (request: APIRequestContext, mode: string) =>
  request.post(`${SOLVER}/mode`, {
    data: mode,
    headers: { 'content-type': 'text/plain' },
  });

async function enter(page: Page, request: APIRequestContext, address: string) {
  await page.goto(address);
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto(address);
}

test('calculates a draft, compares, and makes another draft of it', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(240_000);
  const name = `Calcul ${project.name}`;
  await enter(page, request, '/emploi-du-temps/construire');
  await page.getByRole('button', { name: 'Versions' }).click();
  await page.getByLabel('Nom').fill(name);
  await page.getByRole('button', { name: 'Créer ce brouillon' }).click();
  await expect(page.getByText(`${name}, enregistré`)).toBeVisible();

  await page.getByRole('link', { name: 'Compléter automatiquement' }).click();
  await expect(page.getByText('Rien n’empêche de chercher')).toBeVisible();
  await page.getByText('Améliorer cette grille, sans perdant').click();
  await expect(page.getByLabel('Aucun élève n’y perd')).toBeChecked();
  await checkScreen(page);
  await page.getByText('Garder les séances verrouillées').click();
  await page.getByRole('button', { name: 'Régler en détail' }).click();
  await checkScreen(page);

  const start = page.getByRole('button', { name: 'Lancer le calcul' });
  await nextCalculation(request, 'long');
  await start.click();
  const stop = page.getByRole('button', { name: /^Arrêter et garder/ });
  await expect(
    page.getByRole('heading', { name: '3 séances sans place' }),
  ).toBeVisible({ timeout: 30_000 });
  await checkScreen(page);
  await stop.click();
  await expect(
    page.getByRole('heading', { name: /^Le calcul s’est arrêté, la grille/ }),
  ).toBeVisible({ timeout: 30_000 });
  await checkScreen(page);

  await page.getByRole('button', { name: 'Chercher plus longtemps' }).click();
  await nextCalculation(request, 'impossible');
  await start.click();
  await expect(
    page.getByRole('heading', { name: 'Aucune grille complète n’existe' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText('assouplir des contraintes pour ce calcul'),
  ).toBeVisible();
  await checkScreen(page);

  await page.getByRole('button', { name: 'Revenir aux réglages' }).click();
  await nextCalculation(request, 'complete');
  await start.click();
  await expect(
    page.getByRole('heading', { name: 'Une grille complète est trouvée' }),
  ).toBeVisible({ timeout: 60_000 });
  await checkScreen(page);

  await page.getByRole('link', { name: /^Comparer/ }).click();
  await expect(page.getByLabel('Toute l’école, avant et après')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Créer un brouillon avec cette grille' }),
  ).toBeVisible();
  await checkScreen(page);
  await page.getByText('Par professeur').click();
  await expect(
    page.getByRole('columnheader', { name: 'Professeur' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Créer le brouillon' }).click();
  await expect(page).toHaveURL(/\/construire\?/);
  await expect(page.getByText(`${name}, calculé`).first()).toBeVisible();
});

test('repairs a draft from the list of its conflicts', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(60_000);
  const name = `Réparation ${project.name}`;
  await nextCalculation(request, 'complete');
  await enter(page, request, '/emploi-du-temps/construire');
  await page.getByRole('button', { name: 'Versions' }).click();
  await page.getByLabel('Nom').fill(name);
  await page.getByRole('button', { name: 'Créer ce brouillon' }).click();
  await expect(page.getByText(`${name}, enregistré`)).toBeVisible();
  await page
    .getByRole('button', { name: /conflit/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Proposer une réparation' }).click();
  const drawer = page.getByRole('dialog');
  const choose = drawer.getByRole('button', {
    name: 'Choisir cette proposition (1)',
  });
  await expect(choose).toBeVisible();
  await checkScreen(page);
  await choose.click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Proposition appliquée.')).toBeVisible();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByText('Annulé.')).toBeVisible();
});

test('proposes other hours for the lessons of a day', async ({
  page,
  request,
  viewport,
}, { project }) => {
  test.setTimeout(60_000);
  const query = `?jour=${DAYS[project.name]}`;
  await enter(page, request, `/emploi-du-temps/aujourd-hui${query}`);
  await page.getByRole('button', { name: 'Déclarer une absence' }).click();
  const drawer = page.getByRole('dialog');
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

  if (viewport!.width >= 768)
    await page.getByRole('link', { name: 'Proposer d’autres heures' }).click();
  else await page.goto(`/emploi-du-temps/aujourd-hui/reparer${query}`);
  await expect(page.getByText('Quels cours peuvent bouger ?')).toBeVisible();
  await checkScreen(page);
  const asked = page
    .getByRole('group', { name: 'Cours qui cherchent une autre heure' })
    .getByRole('checkbox');
  const total = await asked.count();
  for (let index = 1; index < total; index++)
    await asked.nth(index).press('Space');
  await nextCalculation(request, 'impossible');
  await page.getByRole('button', { name: 'Chercher des propositions' }).click();
  await expect(
    page.getByText('Rien trouvé en quelques secondes'),
  ).toBeVisible();
  await checkScreen(page);
  await nextCalculation(request, 'complete');
  await page
    .getByRole('button', { name: 'Chercher dans toute l’école' })
    .click();
  const accept = page.getByRole('button', {
    name: 'Accepter cette proposition',
  });
  await expect(accept).toBeVisible();
  await checkScreen(page);
  await accept.click();
  await expect(page.getByText(/cours déplacés?\./)).toBeVisible();
  await expect(page.getByText(/déplacé/i).first()).toBeVisible();
});
