import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  signOut,
  test,
} from './school';

/** Each one has its own pupils and its own hours: they share a school */
const PROJECTS = ['computer', 'phone', 'firefox', 'webkit'];
const EVENING_HOURS = [
  ['17:45', '18:10'],
  ['18:15', '18:40'],
  ['18:45', '19:10'],
  ['19:15', '19:40'],
];

/** A Wednesday when the fictional school is open */
const DETENTION_DAY = '2027-01-13';
const EXCLUSION = { from: '2027-01-14', to: '2027-01-15' };

/** Before the hour when the families read what is new, then from that hour to the evening */
const SHOWN_TO_FAMILY = /La famille (le lira|peut le lire)/;

interface Pupil {
  id: string;
  firstName: string;
  lastName: string;
}

const nameOf = ({ firstName, lastName }: Pupil) => `${firstName} ${lastName}`;

/** The pupils that the teacher who is signed in can write about, in the first of their groups */
async function pupilsOf(page: Page) {
  const read = async (path: string) => {
    const answer = await page.request.get(`/api/records/${path}`);
    const { data } = await answer.json();
    return data;
  };
  const { groups } = await read('groups');
  const { pupils } = await read(`groups/${groups[0].id}/pupils`);
  return pupils as Pupil[];
}

async function choosePupil(page: Page, label: string, pupil: Pupil) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(label).fill(pupil.lastName);
  await dialog
    .getByRole('button', {
      name: new RegExp(`^${pupil.lastName} ${pupil.firstName}`),
    })
    .first()
    .click();
}

/** A button that never comes fails at once, instead of at the end of the test */
test.beforeEach(({ page }) => page.setDefaultTimeout(15_000));

const shooter =
  (page: Page, name: string) =>
  (what: string): Promise<unknown> =>
    page.screenshot({
      path: `.e2e/record-${what}-${name}.png`,
      fullPage: true,
    });

test('lets a teacher report and punish, and the school decide', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(240_000);
  const shoot = shooter(page, project.name);
  const dialog = page.getByRole('dialog');
  const facts = `Une bagarre dans la cour, ${project.name}`;
  const reason = `Violence envers un élève, ${project.name}`;

  await page.goto('/suivi');
  await signIn(page, await activeLogin(request, 'claire.martin'));
  await expect(
    page.getByRole('heading', { name: 'Suivi des élèves' }),
  ).toBeVisible();
  const others = (await pupilsOf(page)).filter(
    ({ lastName }) => lastName !== 'Martin',
  );
  const pupil = others[project.name === 'computer' ? 0 : 1];

  await page.getByRole('button', { name: 'Signaler un incident' }).click();
  await choosePupil(page, 'Ajouter un élève', pupil);
  await dialog.getByLabel('Type d’incident').selectOption({ index: 1 });
  await dialog.getByLabel('Ce qui s’est passé').fill(facts);
  await checkScreen(page);
  await shoot('report');
  await dialog.getByRole('button', { name: 'Signaler', exact: true }).click();
  await expect(page.getByText(facts)).toBeVisible();

  await page.getByRole('button', { name: 'Donner une punition' }).click();
  await choosePupil(page, 'Chercher un élève', pupil);
  await dialog.getByLabel('Motif').fill('Bavardages');
  await dialog.getByLabel('Travail à faire').fill('Exercice 4');
  await checkScreen(page);
  await shoot('punish');
  await dialog.getByRole('button', { name: 'Donner cette punition' }).click();
  await expect(page.getByText('À faire : Exercice 4').first()).toBeVisible();
  await expect(page.getByText(SHOWN_TO_FAMILY).first()).toBeVisible();
  await checkScreen(page);
  await shoot('teacher');
  await signOut(page);

  await page.goto('/suivi');
  await signIn(page, await activeLogin(request, 'louise.boyer'));
  await setUpSecondStep(page);
  await page.goto('/suivi');
  await expect(page.getByText(facts)).toBeVisible();
  await checkScreen(page);
  await shoot('incidents');
  await page
    .getByRole('listitem')
    .filter({ hasText: facts })
    .getByRole('link')
    .click();
  await page.getByLabel('Réponse à la personne').fill('Vu avec la famille');
  await page
    .getByRole('button', {
      name: `Préparer une sanction pour ${nameOf(pupil)}`,
    })
    .click();
  await dialog.getByLabel('Mesure').selectOption('school_exclusion');
  await dialog.getByLabel('Motif').fill(reason);
  await dialog.getByLabel('Premier jour').fill(EXCLUSION.from);
  await dialog.getByLabel('Dernier jour').fill(EXCLUSION.to);
  await dialog
    .getByLabel('Élève entendu le')
    .fill(new Date().toLocaleDateString('sv'));
  await checkScreen(page);
  await shoot('prepare');
  await dialog.getByRole('button', { name: 'Préparer' }).click();
  await expect(page.getByText(`Motif : ${reason}`)).toBeVisible();
  await expect(page.getByLabel('Réponse à la personne')).toHaveValue(
    'Vu avec la famille',
  );
  await page.getByRole('button', { name: 'Marquer comme traité' }).click();
  await expect(page.getByRole('button', { name: 'Rouvrir' })).toBeVisible();
  await checkScreen(page);
  await shoot('incident');

  await signOut(page);

  await page.goto('/suivi');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto('/suivi?vue=sanctions');
  const prepared = page.getByRole('listitem').filter({ hasText: reason });
  await prepared.getByRole('button', { name: 'Décider' }).click();
  await dialog.getByText('Tout de suite').click();
  await checkScreen(page);
  await shoot('decide');
  await dialog.getByRole('button', { name: 'Décider cette sanction' }).click();
  await expect(prepared).toHaveCount(0);

  await page.goto(`/suivi/eleves/${pupil.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    nameOf(pupil),
  );
  await expect(page.getByText(facts)).toBeVisible();
  const decided = page.getByRole('listitem').filter({ hasText: reason });
  await expect(decided.getByText('La famille peut le lire')).toBeVisible();
  await checkScreen(page);
  await shoot('pupil');
  await decided.getByRole('button', { name: /^Autres actions/ }).click();
  await page.getByRole('menuitem', { name: 'Faire un courrier' }).click();
  await expect(dialog.getByText(new RegExp(reason)).first()).toBeVisible();
  await checkScreen(page);
});

test('gives a detention, and tells who has come', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(180_000);
  const shoot = shooter(page, project.name);
  const dialog = page.getByRole('dialog');
  await page.goto('/suivi');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto('/suivi');
  const pupil = (await pupilsOf(page))[2 + PROJECTS.indexOf(project.name)];
  await page.getByRole('button', { name: 'Donner une punition' }).click();
  await choosePupil(page, 'Chercher un élève', pupil);
  await dialog.getByLabel('Punition').selectOption('detention');
  await dialog.getByLabel('Motif').fill('Retards répétés');
  await dialog.getByLabel('Jour').fill(DETENTION_DAY);
  await dialog.getByLabel('De', { exact: true }).fill('18:30');
  await dialog.getByLabel('À', { exact: true }).fill('19:30');
  await dialog.getByRole('button', { name: 'Donner cette punition' }).click();
  await expect(page.getByText(/c’est noté/).first()).toBeVisible();

  await page.goto(`/retenues?jour=${DETENTION_DAY}`);
  await expect(page.getByText(pupil.firstName).first()).toBeVisible();
  await expect(page.getByText('Retards répétés')).toHaveCount(0);
  await checkScreen(page);
  await shoot('detentions');

  await page.goto('/suivi?vue=suivre');
  await expect(page.getByText('Motif : Retards répétés').first()).toBeVisible();
  await checkScreen(page);

  await page.goto('/amenagements');
  await page.getByRole('button', { name: 'Ajouter des aménagements' }).click();
  await choosePupil(page, 'Chercher un élève', pupil);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-09-01');
  await dialog.getByLabel('Au', { exact: true }).fill('2027-07-03');
  await dialog
    .getByLabel('Aménagements, un par ligne')
    .fill('Un tiers de temps en plus');
  await checkScreen(page);
  await shoot('plan');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(
    page.getByText('Attend l’accord de la famille').first(),
  ).toBeVisible();
  await checkScreen(page);
  await shoot('plans');

  await page.goto('/reglages');
  const kinds = page.getByRole('list', { name: 'Types d’incident' });
  await expect(kinds.getByRole('listitem').first()).toBeVisible();
  await checkScreen(page);
  await shoot('settings');
});

test('shows a detention on the timetable of the pupil', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(120_000);
  const dialog = page.getByRole('dialog');
  const hours = EVENING_HOURS[PROJECTS.indexOf(project.name)];
  await page.goto('/suivi');
  await signIn(page, await activeLogin(request, 'louise.boyer'));
  await setUpSecondStep(page);
  await page.goto('/suivi');
  await page.getByRole('button', { name: 'Donner une punition' }).click();
  const pupil = { id: '', firstName: 'Léa', lastName: 'Martin' };
  await choosePupil(page, 'Chercher un élève', pupil);
  await dialog.getByLabel('Punition').selectOption('detention');
  await dialog.getByLabel('Motif').fill('Bavardages');
  await dialog.getByLabel('Travail à faire').fill('Exercice 4');
  await dialog.getByLabel('Jour').fill(DETENTION_DAY);
  await dialog.getByLabel('De', { exact: true }).fill(hours[0]);
  await dialog.getByLabel('À', { exact: true }).fill(hours[1]);
  await dialog.getByRole('radio', { name: 'Tout de suite' }).press('Space');
  await dialog.getByRole('button', { name: 'Donner cette punition' }).click();
  await expect(page.getByText(/c’est noté/).first()).toBeVisible();
  await signOut(page);

  const address = `/emploi-du-temps?jour=${DETENTION_DAY}`;
  await page.goto(address);
  await signIn(page, await activeLogin(request, 'lea.martin'));
  await expect(page.getByText('Retenue').first()).toBeVisible();
  await expect(page.getByText('Bavardages')).toHaveCount(0);
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/record-timetable-${project.name}.png`,
    fullPage: true,
  });
});

test('lets a family read and sign the notebook', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(180_000);
  const shoot = shooter(page, project.name);
  const dialog = page.getByRole('dialog');
  const text = `Matériel de dessin oublié, ${project.name}`;
  await page.goto('/suivi');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto('/suivi');
  await page.getByRole('button', { name: 'Écrire dans le carnet' }).click();
  const lea = { id: '', firstName: 'Léa', lastName: 'Martin' };
  await choosePupil(page, 'Chercher un élève', lea);
  await dialog.getByLabel('Message').fill(text);
  await dialog.getByText('Tout de suite').click();
  await checkScreen(page);
  await shoot('word');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText(/Mot écrit pour/).first()).toBeVisible();
  await page.goto('/suivi?vue=carnet');
  await expect(page.getByText(text)).toBeVisible();
  await checkScreen(page);
  await signOut(page);

  await page.goto('/carnet');
  await signIn(page, await activeLogin(request, 'claire.martin'));
  const card = page.locator('ae-request-card').filter({ hasText: text });
  await expect(card).toBeVisible();
  await checkScreen(page);
  await shoot('family');
  await card.getByRole('button', { name: /^J’ai lu/ }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText('Vous l’avez lu').first()).toBeVisible();
  await checkScreen(page);
  await signOut(page);

  await page.goto('/carnet');
  await signIn(page, await activeLogin(request, 'lea.martin'));
  await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByText('Lu par un responsable').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^J’ai lu/ })).toHaveCount(0);
  await checkScreen(page);
  await shoot('own');
});
