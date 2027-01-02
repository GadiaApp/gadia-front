import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

/** The smallest PNG image */
const POINT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const image = (name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: POINT,
});

test('gives the photos to the pupils, then shows them by class', async ({
  page,
  request,
}) => {
  test.slow();
  await page.goto('/personnes');
  await signIn(page, await activeLogin(request, 'jade.brun'));
  await setUpSecondStep(page);
  await page.getByRole('link', { name: 'Importer les photos' }).click();
  await page
    .locator('input[type=file]:not([webkitdirectory])')
    .setInputFiles([image('MARTIN_Lea.png'), image('INCONNU_Zoe.png')]);
  await page.getByRole('button', { name: 'Lancer l’attribution' }).click();
  await expect(
    page.getByRole('list', { name: 'Photos attribuées' }),
  ).toContainText('Martin Léa');
  await expect(
    page.getByRole('list', { name: 'Fichiers non attribués' }),
  ).toContainText('INCONNU_Zoe.png');
  await checkScreen(page);
  await page.getByRole('button', { name: 'Enregistrer 1 photo' }).click();
  await expect(page.getByText('1 photo enregistrée.')).toBeVisible();

  await page.goto('/classes');
  await page.getByRole('link', { name: /2de B/ }).first().click();
  await page.getByRole('tab', { name: 'Trombinoscope' }).click();
  const lea = page.getByRole('button', { name: 'Photo de Léa Martin' });
  await expect(lea.locator('img')).toBeVisible();
  await checkScreen(page);

  await lea.click();
  const window = page.getByRole('dialog');
  const chooser = page.waitForEvent('filechooser');
  await window.getByRole('button', { name: 'Choisir un fichier' }).click();
  await (await chooser).setFiles(image('lea.png'));
  await expect(window.getByLabel('Aperçu de la photo')).toBeVisible();
  await checkScreen(page);
  await window.getByRole('button', { name: 'Tourner' }).click();
  await window.getByRole('button', { name: 'Enregistrer la photo' }).click();
  await expect(
    window.getByRole('button', { name: 'Supprimer la photo' }),
  ).toBeVisible();

  await page.goto('/trombinoscopes');
  const staff = page.getByRole('list', { name: 'Trombinoscope' });
  await expect(staff.getByRole('button').first()).toBeVisible();
  await checkScreen(page);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Exporter celles des élèves' }).click();
  expect((await download).suggestedFilename()).toBe('photos.zip');
});
