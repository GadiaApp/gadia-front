import { Page } from '@playwright/test';

import {
  activeLogin,
  checkScreen,
  expect,
  setUpSecondStep,
  signIn,
  test,
} from './school';

const NAME = 'Lycée Connecté';
const heading = (name: string) => ({ name, level: 1 }) as const;

const press = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click();
const pressInWindow = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true }).click();

/**
 * The provider is never reached: Gadia refuses the addresses of this computer. The tests of the API
 * go through a false one.
 */
test('opens a space with a provider, then switches it off', async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const name = `Lycée ${Date.now()}`;
  const provider = page.getByRole('listitem').filter({ hasText: name });
  await page.goto('/reglages');
  await signIn(page, await activeLogin(request, 'karim.picard'));
  await setUpSecondStep(page);
  await page.getByRole('link', { name: 'Régler la connexion' }).click();
  await expect(page.getByRole('heading', heading('Connexion'))).toBeVisible();
  await page.getByRole('button', { name: /^Ajouter un/ }).click();
  await checkScreen(page);
  await page.getByLabel('Nom affiché').fill(name);
  await page
    .getByLabel('Adresse de l’ENT')
    .fill(`https://ent-${Date.now()}.example.org`);
  await page.getByLabel('Identifiant donné par l’ENT').fill('gadia');
  await page.getByLabel('Secret', { exact: true }).fill('a secret');
  await press(page, 'Enregistrer l’ENT');
  await expect(
    page.getByRole('textbox', { name: /^Adresse de retour/ }),
  ).toHaveValue(/\/return$/);
  await page
    .locator('gadia-provider-form')
    .getByRole('button', { name: 'Fermer' })
    .click();
  await press(page, `Activer ${name}`);
  await expect(
    provider.first().getByText('Activé', { exact: true }),
  ).toBeVisible();

  const parents = page.getByRole('group', { name: 'Espace Parents' });
  const ways = parents.locator('label');
  await ways.filter({ hasText: name }).click();
  await ways.filter({ hasText: 'Compte Gadia' }).click();
  await expect(page.getByText('1 espace change')).toBeVisible();
  await checkScreen(page);
  await press(page, 'Vérifier et enregistrer');
  await expect(page.getByRole('dialog')).toContainText('relié');
  await checkScreen(page);
  await pressInWindow(page, 'Enregistrer');
  await expect(page.getByText('Réglage enregistré.')).toBeVisible();

  const family = await (await browser.newContext({ baseURL })).newPage();
  await family.goto('/connexion');
  await expect(
    family.getByRole('button', { name: `Se connecter avec ${name}` }),
  ).toBeVisible();
  await checkScreen(family);
  await family.goto('/connexion?probleme=ent-injoignable');
  await expect(family.getByText(`${name} ne répond pas`)).toBeVisible();
  await checkScreen(family);
  await family.goto('/relier');
  await expect(
    family.getByRole('heading', heading('Revenez depuis votre ENT')),
  ).toBeVisible();
  await checkScreen(family);

  await press(page, `Désactiver ${name}`);
  await page
    .getByRole('dialog')
    .getByText('Ouvrir le compte Gadia', { exact: true })
    .click();
  await checkScreen(page);
  await pressInWindow(page, 'Désactiver');
  await expect(
    provider.first().getByText('Désactivé', { exact: true }),
  ).toBeVisible();
  await expect(parents.getByText('Fermé')).toHaveCount(0);
  await expect(page.getByText(/espaces? change/)).toHaveCount(0);
  await family.goto('/connexion');
  await expect(family.getByLabel('Identifiant')).toBeVisible();
  await expect(
    family.getByRole('button', { name: `Se connecter avec ${name}` }),
  ).toHaveCount(0);
  await family.context().close();
});

test('links an account, then asks about the device', async ({ page }) => {
  const give = (path: string, data: object) =>
    page.route(path, (route) =>
      route.fulfill({ json: { success: true, data } }),
    );
  await give('**/api/auth/link', {
    provider: { id: '6f1c7a52-8d0e-4c39-9a57-2f3f0d9e1b11', name: NAME },
    shownName: 'Sylvie Colin',
    returnTo: '/',
    signOutUrl: null,
  });
  await page.goto('/relier');
  await expect(page.getByText('Sylvie Colin')).toBeVisible();
  await checkScreen(page);
  await press(page, 'Je n’ai pas de code');
  await checkScreen(page);
  await press(page, 'J’ai déjà un mot de passe Gadia');
  await checkScreen(page);

  await give('**/api/auth/session', {
    step: 'done',
    login: 'sylvie.colin',
    firstName: 'Sylvie',
    lastName: 'Colin',
    roles: ['guardian'],
    actions: [],
    canLend: false,
    elsewhere: [],
    asksDevice: true,
    isShared: true,
    openedAt: new Date().toISOString(),
  });
  await give('**/api/auth/device', {});
  await page.goto('/');
  await expect(
    page.getByRole('heading', heading('C’est votre appareil personnel ?')),
  ).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: /^Oui, rester connecté/ }).click();
  await expect(
    page.getByRole('heading', heading('Cet appareil est enregistré')),
  ).toBeVisible();
  await checkScreen(page);
});
