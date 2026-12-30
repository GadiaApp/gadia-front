import { BrowserContext, Page } from '@playwright/test';

import {
  activeLogin,
  expect,
  checkScreen,
  signIn,
  signOut,
  teacherAtWork,
  test,
} from './school';

const NAMES = ['computer', 'phone', 'firefox', 'webkit'];

/** The first ranks are for the tests with a network */
const rankOf = (name: string, turn: number) =>
  NAMES.length * (turn + 2) + NAMES.indexOf(name);

const rowOf = (page: Page, index: number) =>
  page.locator('ae-roll-call-row').nth(index);

const KEPT = 'Appel enregistré sur cet appareil';

/** Another test may have announced the absence of a pupil: the application then asks about them */
async function finish(page: Page, result: string | RegExp = KEPT) {
  await page.getByRole('button', { name: 'Terminer l’appel' }).click();
  const sheet = page.getByRole('dialog');
  const done = page.getByText(result);
  await expect(done.or(sheet)).toBeVisible();
  if (await sheet.isVisible())
    await sheet.getByRole('button', { name: 'Terminer l’appel' }).click();
  await expect(done).toBeVisible();
}

/** What the device keeps of the lessons, as a text */
const readKept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const opening = indexedDB.open('gadia-roll-calls');
        opening.onsuccess = () => {
          const base = opening.result;
          if (!base.objectStoreNames.contains('lessons')) return resolve('[]');
          const store = base.transaction('lessons').objectStore('lessons');
          const all = store.getAll();
          all.onsuccess = () => resolve(JSON.stringify(all.result));
        };
      }),
  );

/** The lists of the day are on the device */
const waitForLists = (page: Page) =>
  expect.poll(async () => JSON.parse(await readKept(page)).length).toBe(2);

/** The code of the application is on the device */
const waitForCode = (page: Page) =>
  page.waitForFunction(async () => {
    const names = await caches.keys();
    const name = names.find((one) => one.endsWith('assets:application:cache'));
    const files = name ? await (await caches.open(name)).keys() : [];
    return files.length > 90;
  });

async function reopen(context: BrowserContext, page: Page) {
  await page.close();
  const next = await context.newPage();
  await next.goto('/appel');
  return next;
}

test.describe('without a network', () => {
  test.use({ serviceWorkers: 'allow' });

  test('keeps a roll call through a closed application, then sends it once', async ({
    page: first,
    context,
    request,
    browserName,
  }, { project }) => {
    test.skip(browserName !== 'chromium', 'Playwright only cuts Chromium');
    test.setTimeout(120_000);
    const login = await activeLogin(
      request,
      teacherAtWork(rankOf(project.name, 0)),
    );
    await first.goto('/appel');
    await signIn(first, login);
    await expect(rowOf(first, 0)).toBeVisible();
    await waitForLists(first);
    await waitForCode(first);
    await context.setOffline(true);
    await rowOf(first, 0).getByRole('radio', { name: 'Absent' }).press('Space');
    await expect.poll(() => readKept(first)).toContain('"state":"absent"');

    const page = await reopen(context, first);
    await expect(page.getByText('Le serveur ne répond pas')).toBeVisible();
    await expect(
      rowOf(page, 0).getByRole('radio', { name: 'Absent' }),
    ).toBeChecked();
    await checkScreen(page);
    await finish(page);
    await checkScreen(page);

    await page.getByRole('button', { name: 'Corriger l’appel' }).click();
    await rowOf(page, 2).getByRole('radio', { name: 'Absent' }).press('Space');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText(KEPT)).toBeVisible();
    await expect(page.getByText('Absence', { exact: true })).toHaveCount(2);

    await context.setOffline(false);
    await expect(page.getByText('Appel terminé')).toBeVisible();
    await expect(page.getByText('Absence', { exact: true })).toHaveCount(2);
    await expect(page.getByText('Le serveur ne répond pas')).toBeHidden();
    await expect(page.getByText(/Quelqu’un d’autre a noté/)).toBeHidden();
    await page.reload();
    await expect(page.getByText('Appel terminé')).toBeVisible();
  });
});

test('waits for the same person, and shows nothing to another one', async ({
  page,
  request,
}, { project }) => {
  test.setTimeout(120_000);
  const other = await activeLogin(
    request,
    teacherAtWork(rankOf(project.name, 1)),
  );
  const login = await activeLogin(
    request,
    teacherAtWork(rankOf(project.name, 2)),
  );
  await page.goto('/appel');
  await signIn(page, login);
  await expect(rowOf(page, 0)).toBeVisible();
  await waitForLists(page);
  const title = await page.getByRole('heading', { level: 1 }).textContent();
  const name = await rowOf(page, 0).locator('.ae-rollcall__name').textContent();

  const sending = (url: URL) => url.pathname.endsWith('/roll-call');
  await page.route(sending, (route) =>
    route.request().method() === 'PUT' ? route.abort() : route.continue(),
  );
  await finish(page);
  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('pas encore parti');
    void dialog.accept();
  });
  await signOut(page);
  await page.unroute(sending);
  await page.goto('/appel?vue=jour');
  await signIn(page, other);
  await expect(page.getByRole('heading', { name: 'Maintenant' })).toBeVisible();
  await expect(page.getByText('Enregistré sur cet appareil')).toBeHidden();
  const kept: { login: string }[] = JSON.parse(await readKept(page));
  const left = kept.filter((lesson) => lesson.login === login);
  expect(left).toHaveLength(1);
  expect(left[0]).toMatchObject({ content: null, draft: [] });
  expect(JSON.stringify(left)).not.toContain(name!.trim().split(' ')[0]);
  await signOut(page);

  await page.goto('/appel');
  await signIn(page, login);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title!);
  await expect(page.getByText('Appel terminé')).toBeVisible();
});

test('keeps nothing on a shared computer, and says so', async ({
  page,
  request,
}, { project }) => {
  const login = await activeLogin(
    request,
    teacherAtWork(rankOf(project.name, 3)),
  );
  await page.goto('/appel');
  await page.getByText('Ordinateur partagé').click();
  await signIn(page, login);
  await expect(rowOf(page, 0)).toBeVisible();
  await page.route(
    (url) => url.pathname.endsWith('/roll-call'),
    (route) => route.abort(),
  );
  await finish(page, /cet appareil ne garde aucun appel/);
  await expect(rowOf(page, 0)).toBeVisible();
  expect(await readKept(page)).toBe('[]');
});
