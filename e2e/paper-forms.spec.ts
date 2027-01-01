import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

interface Named {
  id: string;
  name: string;
}
interface Year extends Named {
  state: string;
}
interface Electives {
  version: number;
}

const read = async <Data>(page: Page, url: string) => {
  const answer = await page.request.get(url);
  expect(answer.status(), url).toBe(200);
  return ((await answer.json()) as { data: Data }).data;
};

/** Three subjects to choose two of, for the last level: no other test uses it */
async function offerSubjects(page: Page) {
  const years = await read<Year[]>(page, '/api/years');
  const year = years.find(({ state }) => state === 'upcoming')!;
  const level = (await read<Named[]>(page, '/api/levels')).at(-1)!;
  const subjects = (await read<Named[]>(page, '/api/subjects')).slice(0, 3);
  const url = `/api/years/${year.id}/levels/${level.id}/electives`;
  const { version } = await read<Electives>(page, url);
  const answer = await page.request.put(url, {
    data: {
      version,
      blocks: 2,
      offers: subjects.map(({ id }) => ({
        subjectId: id,
        minSize: 1,
        maxSize: 35,
        maxTogether: 2,
      })),
    },
  });
  expect(answer.status()).toBe(200);
  return { year, level, subjects };
}

test('asks the wishes on paper, and writes the answers', async ({
  page,
  request,
}) => {
  test.slow();
  await page.goto('/annee/preparer');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  const isPrepared = page.getByText('Comptes jamais activés');
  const create = page.getByRole('button', { name: /^Créer l’année 20/ });
  await expect(isPrepared.or(create)).toBeVisible();
  if (await create.isVisible()) await create.click();
  await expect(isPrepared).toBeVisible();
  const { year, level, subjects } = await offerSubjects(page);

  await page.goto(
    `/questionnaires/nouveau?annee=${year.id}&niveau=${level.id}`,
  );
  await expect(
    page.getByRole('img', { name: /^Aperçu de la feuille/ }),
  ).toBeVisible();
  await page.getByLabel('À rendre à qui').fill('votre professeur principal');
  await checkScreen(page);
  await page.getByRole('button', { name: 'Enregistrer et continuer' }).click();

  const prepare = page.getByRole('button', {
    name: /^Préparer \d+ feuilles?$/,
  });
  await expect(prepare).toBeEnabled();
  await checkScreen(page);
  await prepare.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Préparer/ })
    .click();
  await expect(page.getByText(/feuilles? prêtes? depuis le/)).toBeVisible();
  await checkScreen(page);
  const link = page
    .getByRole('link', { name: /^Télécharger les feuilles de/ })
    .first();
  const file = await page.request.get((await link.getAttribute('href'))!);
  expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');

  const pages = page.getByRole('navigation', { name: 'Ce questionnaire' });
  await pages.getByRole('link', { name: 'Scans' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'copieur.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('This is not a scan'),
  });
  await expect(page.getByText('Ce fichier ne s’ouvre pas')).toBeVisible({
    timeout: 30_000,
  });
  await checkScreen(page);

  await pages.getByRole('link', { name: 'Feuilles manquantes' }).click();
  await page
    .getByRole('button', { name: /^Saisir la réponse de/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Saisir la réponse' });
  const tiles = dialog.getByRole('group', { name: 'Sa réponse' });
  for (const index of [0, 1])
    await tiles.getByRole('button').nth(index).click();
  await checkScreen(page);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText(/^Réponse de .* enregistrée\.$/)).toBeVisible();

  await pages.getByRole('link', { name: 'Résultats' }).click();
  await expect(page.getByText(subjects[0].name).first()).toBeVisible();
  await checkScreen(page);
  await page.getByText('Par élève', { exact: true }).click();
  await page.getByRole('link', { name: /^Corriger la réponse de/ }).click();
  await expect(page.getByText('2 cases cochées.')).toBeVisible();
  await checkScreen(page);

  await page.goto(
    `/annee/preparer/groupes/voeux?annee=${year.id}&niveau=${level.id}`,
  );
  await page.getByRole('button', { name: 'Enregistrer 1 vœu' }).click();
  await expect(page.getByText('1 vœu enregistré.')).toBeVisible();
  await checkScreen(page);

  await page.goto('/questionnaires');
  await expect(page.getByText(/^1 feuille revenue sur/)).toBeVisible();
  await checkScreen(page);
});
