import { readFile } from 'node:fs/promises';

import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  headTeacherOfClassOf,
  setUpSecondStep,
  signIn,
  signOut,
  teacherAtWork,
  test,
} from './school';

const NAMES = ['computer', 'phone', 'firefox', 'webkit'];

/** After the teachers of the other tests about the roll call */
const FIRST_RANK = 24;

/** The teacher notes the first pupil as absent, and the second one as late */
async function callRoll(page: Page, login: string) {
  await page.goto('/appel');
  await signIn(page, login);
  const rowOf = (index: number) => page.locator('ae-roll-call-row').nth(index);
  await rowOf(0).getByRole('radio', { name: 'Absent' }).press('Space');
  await rowOf(1).getByRole('radio', { name: 'Retard' }).press('Space');
  await expect(page.getByText('1 absent, 1 retard').first()).toBeVisible();
  await page.getByRole('button', { name: 'Terminer l’appel' }).last().click();
  const sheet = page.getByRole('dialog');
  const done = page.getByText('Appel terminé');
  await expect(done.or(sheet)).toBeVisible();
  if (await sheet.isVisible())
    await sheet.getByRole('button', { name: 'Terminer l’appel' }).click();
  await expect(done).toBeVisible();
  await signOut(page);
}

/** From what is read before to the file that is printed */
async function writeLetter(page: Page, name: string) {
  await page.getByRole('button', { name: 'Faire un courrier' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Modèle').selectOption('Absence sans réponse');
  await expect(
    drawer.getByRole('heading', { name: /^Exemple, pour/ }),
  ).toBeVisible();
  await expect(drawer.getByText('Vu avec sa mère.')).toBeHidden();
  await checkScreen(page);
  await page.screenshot({ path: `.e2e/letters-preview-${name}.png` });
  await drawer.getByRole('button', { name: /^Faire le/ }).click();
  await expect(drawer.getByText(/courriers? prêts?/)).toBeVisible();
  await checkScreen(page);
  const download = page.waitForEvent('download');
  await drawer.getByRole('link', { name: 'Télécharger le PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('courriers.pdf');
  const content = await readFile(await file.path());
  expect(content.subarray(0, 5).toString()).toBe('%PDF-');
  await file.saveAs(`.e2e/letters-${name}.pdf`);
  await drawer.getByRole('button', { name: 'Fermer' }).last().click();
  await expect(page.getByRole('heading', { name: 'Courriers' })).toBeVisible();
}

test('follows an absence from the roll call to the decision', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(240_000);
  const rank = FIRST_RANK + NAMES.indexOf(project.name);
  const teacher = await activeLogin(request, teacherAtWork(rank));
  await callRoll(page, teacher);

  await page.goto('/absences');
  await signIn(page, await activeLogin(request, 'louise.boyer'));
  await setUpSecondStep(page);
  await page.goto('/absences');
  await expect(
    page.getByRole('heading', { name: /appels? pas/ }),
  ).toBeVisible();
  await expect(page.getByText(/^Mis à jour à/)).toBeVisible();
  await expect(
    page.getByRole('heading', { name: /\d retards?/ }),
  ).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-day-${project.name}.png`,
    fullPage: true,
  });

  const isWide = page.viewportSize()!.width >= 768;
  const away = page.getByRole(isWide ? 'region' : 'list', { name: 'Absents' });
  await away.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('radio', { name: 'Acceptée' }).press('Space');
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(drawer.getByText('Choisissez un motif')).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-drawer-${project.name}.png`,
    fullPage: true,
  });
  await drawer.getByLabel('Motif').selectOption({ index: 1 });
  await drawer.getByLabel('Note, facultative').fill('Vu avec sa mère.');
  await drawer
    .getByRole('radio', { name: 'Absent toute la journée' })
    .press('Space');
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(drawer).toBeHidden();
  await expect(away.getByText(/pour la journée/).first()).toBeVisible();
  await expect(away.getByText('Absence justifiée').first()).toBeVisible();

  await away.getByRole('button').first().click();
  await expect(drawer.getByLabel('Note, facultative')).toHaveValue(
    'Vu avec sa mère.',
  );
  await drawer.getByRole('link', { name: 'Voir toutes ses absences' }).click();
  await expect(page).toHaveURL(/\/absences\/eleves\//);
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Acceptée')).toBeVisible();
  await expect(page.getByText('Vu avec sa mère.')).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-pupil-${project.name}.png`,
    fullPage: true,
  });
  await page.getByRole('button', { name: /^Modifier l’absence/ }).click();
  await drawer.getByRole('radio', { name: 'Refusée' }).press('Space');
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Refusée')).toBeVisible();

  await expect(page.getByText('Cette année', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une dispense' }).click();
  await drawer.getByLabel('Matière').selectOption({ index: 1 });
  await drawer
    .getByLabel('Au, inclus')
    .fill(await drawer.getByLabel('Du').inputValue());
  await drawer.getByText('Vient quand même en cours').click();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-exemption-${project.name}.png`,
    fullPage: true,
  });
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(drawer).toBeHidden();
  const exemption = page.getByRole('group', { name: /^Dispense/ });
  await expect(exemption).toBeVisible();
  const pupilPage = page.url();
  await signOut(page);

  await page.goto('/reglages');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto('/reglages');
  await page.getByLabel('Suivre un élève à partir de').fill('1');
  const countsParts = page.getByLabel('Compter aussi les demi-journées');
  if (!(await countsParts.isChecked())) await countsParts.press('Space');
  await page.getByRole('button', { name: 'Enregistrer ces réglages' }).click();
  await expect(page.getByText('Réglages enregistrés.')).toBeVisible();

  await page.goto('/absences');
  await expect(
    page.getByRole('heading', { name: /élèves? à suivre/ }),
  ).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-to-follow-${project.name}.png`,
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Exporter' }).click();
  await drawer
    .getByRole('radio', { name: 'Les demi-journées manquées' })
    .press('Space');
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-export-${project.name}.png`,
    fullPage: true,
  });
  const download = page.waitForEvent('download');
  await drawer.getByRole('button', { name: 'Télécharger' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await expect(drawer).toBeHidden();

  await page.goto(pupilPage);
  await expect(page.getByText(/^À suivre/)).toBeVisible();
  await page.screenshot({
    path: `.e2e/absences-pupil-to-follow-${project.name}.png`,
    fullPage: true,
  });
  await writeLetter(page, project.name);
  await page.getByRole('button', { name: 'Noter comme suivi' }).click();
  await expect(page.getByText(/^À suivre/)).toBeHidden();
  await expect(page.getByText(/suivi par/)).toBeVisible();
  await exemption.getByRole('button', { name: 'Retirer' }).click();
  await expect(exemption).toBeHidden();
  await checkScreen(page);
});

test('shows the week to the head teacher, without any reason', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(180_000);
  const rank = FIRST_RANK + NAMES.length + NAMES.indexOf(project.name);
  const teacher = await activeLogin(request, teacherAtWork(rank));
  await callRoll(page, teacher);
  const head = await activeLogin(request, headTeacherOfClassOf(teacher));
  await page.goto('/ma-classe/absences');
  await signIn(page, head);
  await expect(
    page.getByText('Absence', { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText(/Les motifs sont vus seulement/)).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-class-${project.name}.png`,
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Semaine précédente' }).click();
  await expect(page.getByText('Rien de noté cette semaine')).toBeVisible();
});

test('lets the management choose the reasons', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(120_000);
  const name = `Stage ${project.name}`;
  await page.goto('/reglages');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto('/reglages');
  await expect(
    page.getByRole('heading', { name: 'Motifs d’absence' }),
  ).toBeVisible();
  await checkScreen(page);
  await page.screenshot({
    path: `.e2e/absences-settings-${project.name}.png`,
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Ajouter un motif' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Nom du motif').fill(name);
  await checkScreen(page);
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(drawer).toBeHidden();
  const added = page.getByRole('group', { name });
  await added.getByRole('button', { name: 'Retirer' }).click();
  await expect(added).toBeHidden();
});

test('lets the management change the letters', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(120_000);
  const name = `Lettre ${project.name}`;
  await page.goto('/reglages');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.goto('/reglages');
  await page
    .getByLabel('Coordonnées de l’établissement')
    .fill('12 avenue de l’Observatoire\n25000 Besançon');
  await page
    .getByRole('button', { name: 'Enregistrer les coordonnées' })
    .click();
  await expect(page.getByText('Coordonnées enregistrées.')).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter un modèle' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Nom du modèle').fill(name);
  await drawer.getByLabel('Objet').fill('Absence de {élève}');
  await drawer.getByLabel('Texte').fill('Bonjour,\n\n{motif}');
  await expect(drawer.getByText('Mots inconnus')).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: `.e2e/letters-template-${project.name}.png` });
  await drawer.getByLabel('Texte').fill('Bonjour,\n\n{absences}');
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(drawer).toBeHidden();
  const added = page.getByRole('group', { name });
  await added.getByRole('button', { name: 'Retirer' }).click();
  await expect(added).toBeHidden();
});
