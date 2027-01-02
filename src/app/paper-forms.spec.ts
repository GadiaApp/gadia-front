import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp, useComputer } from './testing';

const JADE = {
  ...PAUL,
  login: 'jade.brun',
  firstName: 'Jade',
  lastName: 'Brun',
  roles: ['management'],
  actions: ['structure.view', 'form.manage', 'pupil.enrol', 'class.manage'],
};
const YEARS = [
  {
    id: 'now',
    name: '2026-2027',
    startsOn: '2026-09-01',
    endsOn: '2027-08-31',
    state: 'current',
  },
  {
    id: 'next',
    name: '2027-2028',
    startsOn: '2027-09-01',
    endsOn: '2028-08-31',
    state: 'upcoming',
  },
];
const LEVELS = [
  { id: 'l2', name: '2de', position: 1 },
  { id: 'l1', name: '1re générale', position: 2 },
];
const LINE = {
  id: 'f1',
  version: 1,
  yearId: 'next',
  levelId: 'l1',
  title: 'Spécialités de première',
  question: 'Quelles spécialités ?',
  isSigned: true,
  giveBackTo: null,
  giveBackOn: null,
  printedAt: '2027-05-12T10:00:00.000Z' as string | null,
  closedAt: null as string | null,
  sheetCount: 3,
  returnedCount: 2,
  reviewCount: 1,
};
const OPTIONS = [
  { id: 'maths', label: 'Mathématiques' },
  { id: 'physics', label: 'Physique-chimie' },
  { id: 'arts', label: 'Arts plastiques' },
];
const CLASS = { id: 'c1', name: '2de A', levelId: 'l2' };
const SHEET = {
  id: 's1',
  version: 4,
  short: '7K4P-2MQX',
  isLarge: false,
  isOwnFamily: false,
  state: 'answered',
  review: null as string[] | null,
  answerIds: ['maths', 'physics'] as string[] | null,
  isDecided: false,
};
const pupil = (id: string, lastName: string, more: object = {}) => ({
  id,
  firstName: 'Lou',
  lastName,
  class: CLASS,
  choice: null,
  sheet: null,
  ...more,
});
const waiting = (id: string, more: object = {}) => ({
  ...SHEET,
  id,
  state: 'review',
  review: ['doubt'],
  answerIds: null,
  ...more,
});
const form = (pupils: object[], more: object = {}) => ({
  ...LINE,
  count: 2,
  options: OPTIONS,
  pupils,
  ...more,
});
const page = (id: string, position: number, more: object = {}) => ({
  id,
  position,
  reason: null,
  role: 'read',
  sheetId: null,
  ...more,
});
const scan = (pages: object[], more: object = {}) => ({
  id: 'scan1',
  name: 'copieur.pdf',
  state: 'read',
  problem: null,
  pagesRead: pages.length,
  pageCount: pages.length,
  createdAt: '2027-05-21T12:00:00.000Z',
  pages,
  ...more,
});
const opened = (id: string, more: object = {}) => ({
  id,
  version: 4,
  review: ['doubt'],
  pageId: 'p1',
  count: 2,
  options: OPTIONS,
  pupil: { id: 'u1', firstName: 'Lou', lastName: 'Colin' },
  short: '7K4P-2MQX',
  answerIds: null,
  zones: OPTIONS.map(({ id: name }, index) => ({
    kind: 'option',
    name,
    x: 0.1,
    y: 0.3 + index / 10,
    width: 0.02,
    height: 0.015,
  })),
  pages: [
    {
      id: 'p1',
      position: 84,
      scanName: 'copieur.pdf',
      boxes: [
        { name: 'maths', state: 'chosen' },
        { name: 'physics', state: 'doubtful' },
        { name: 'arts', state: 'empty' },
      ],
      isSigned: true,
      isStraight: true,
      isLinkedByHand: false,
      hasPicture: true,
    },
  ],
  ...more,
});

describe('Forms on paper', () => {
  let app: TestApp;

  const go = async (url: string) => {
    await app.answer('/api/auth/session', JADE);
    await app.answer('/api/years', YEARS);
    app.http.match('/api/staff/alerts');
    await TestBed.inject(Router).navigateByUrl(url);
    await app.settle();
  };
  const open = async (
    part: string,
    found: object,
    scans: object[] = [],
    query = '',
  ) => {
    await go(`/questionnaires/f1/${part}${query}`);
    await reload(found, scans);
  };
  const reload = async (found: object, scans: object[] = []) => {
    await app.answer('/api/forms/f1', found);
    await app.answer('/api/levels', LEVELS);
    await app.answer('/api/forms/f1/scans', scans);
  };
  const sent = (url: string, method: string) => {
    const request = app.http.expectOne(
      (one) => one.url === url && one.method === method,
    );
    return request.request.body;
  };
  const press = async (key: string, code = key) => {
    app.element.querySelector('[aria-label="Relecture"]')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        code,
        bubbles: true,
        cancelable: true,
      }),
    );
    await app.settle();
  };
  const drop = async (...files: File[]) => {
    const input =
      app.element.querySelector<HTMLInputElement>('input[type=file]')!;
    const list = new DataTransfer();
    for (const file of files) list.items.add(file);
    input.files = list.files;
    input.dispatchEvent(new Event('change'));
    await app.settle();
  };

  beforeEach(() => {
    useComputer();
    app = new TestApp();
  });
  afterEach(() => {
    app.fixture.destroy();
    app.element.remove();
  });

  it('lists the forms with what came back, and what waits for a person', async () => {
    await go('/questionnaires');
    await app.answer('/api/years/next/forms', [LINE]);
    await app.answer('/api/levels', LEVELS);
    expect(app.text()).toContain('2 feuilles revenues sur 3');
    expect(app.button('1 à relire').getAttribute('href')).toBe(
      '/questionnaires/f1/relecture',
    );
  });

  it('suggests the texts of a level, shows the sheet, then creates the form', async () => {
    await go('/questionnaires/nouveau');
    await app.answer('/api/levels', LEVELS);
    expect(app.field('Titre').value).toBe(
      'Spécialités de 1re générale, 2027–2028',
    );
    app.type('À rendre à qui', ' votre professeur principal ');
    await new Promise((resolve) => setTimeout(resolve, 800));
    await app.answer('/api/years/next/forms/preview', { svg: '<svg/>' });
    const picture = app.element.querySelector<HTMLImageElement>('aside img')!;
    expect(picture.src).toContain('data:image/svg+xml');

    await app.click('Enregistrer et continuer');
    expect(sent('/api/years/next/forms', 'POST')).toEqual({
      levelId: 'l1',
      title: 'Spécialités de 1re générale, 2027–2028',
      question: 'Quelles spécialités souhaitez-vous suivre à la rentrée 2027 ?',
      isSigned: true,
      giveBackTo: 'votre professeur principal',
      giveBackOn: null,
    });
  });

  it('prepares a sheet for the classes of the level below, and for nobody else', async () => {
    const elsewhere = { id: 'c9', name: 'Tle A', levelId: 'l9' };
    await open(
      'impression',
      form(
        [
          pupil('u1', 'Colin'),
          pupil('u2', 'Denis'),
          pupil('u3', 'Morel', { class: elsewhere }),
        ],
        { printedAt: null, sheetCount: 0 },
      ),
    );
    expect(app.text()).not.toContain('Tle A');
    const search = app.element.querySelector<HTMLInputElement>(
      '[aria-label^="Chercher un élève pour"], input[type=search]',
    )!;
    search.value = 'coli';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await app.settle();
    const [found] = app.element.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Élèves trouvés"] button',
    );
    found.click();
    await app.settle();
    await app.click('Préparer 2 feuilles');
    const confirm = [
      ...app.element.querySelectorAll<HTMLButtonElement>('dialog button'),
    ].find((one) => one.textContent?.trim() === 'Préparer 2 feuilles')!;
    confirm.click();
    await app.settle();
    expect(sent('/api/forms/f1/sheets', 'POST')).toEqual({
      version: 1,
      classIds: ['c1'],
      largePupilIds: ['u1'],
    });
  });

  it('goes on with the next scans when one of them is refused', async () => {
    await open('scans', form([]));
    await drop(
      new File(['a'], 'premier.pdf', { type: 'application/pdf' }),
      new File(['b'], 'second.pdf', { type: 'application/pdf' }),
    );
    await app.refuse('/api/forms/f1/scans', 413, 'E_SCAN_TOO_LARGE');
    expect(app.text()).toContain('1 fichier refusé');
    expect(app.text()).toContain('Envoi de second.pdf');
    await app.answer('/api/forms/f1/scans', { id: 'scan1' });
    await reload(form([]), [scan([])]);
    expect(app.text()).toContain('La lecture est terminée.');
  });

  it('shows how far a scan is, then reads the answers once it is over', async () => {
    const reading = scan([], { state: 'reading', pagesRead: 8, pageCount: 20 });
    await open('scans', form([]), [reading]);
    expect(app.text()).toContain('Page 8 sur 20');
    await new Promise((resolve) => setTimeout(resolve, 3100));
    await app.answer('/api/forms/f1/scans', [scan([])]);
    await reload(form([]), [scan([])]);
    expect(app.text()).toContain('La lecture est terminée.');
  });

  it('accounts for every page, and links one that could not be read', async () => {
    const sheets = [pupil('u1', 'Colin', { sheet: SHEET })];
    const pages = [
      page('p1', 1, { sheetId: 's1' }),
      page('p2', 2, { role: 'blank' }),
      page('p3', 3, { role: 'unreadable', reason: 'code' }),
    ];
    await open('pages', form(sheets), [scan(pages)]);
    expect(app.text()).toContain('1 page illisible');
    await app.click('Rattacher, Page 3');
    const code = app.element.querySelector<HTMLInputElement>('dialog input')!;
    code.value = '7K4P2MQX';
    code.dispatchEvent(new Event('input', { bubbles: true }));
    await app.settle();
    await app.click('Rattacher');
    expect(sent('/api/form-pages/p3/sheet', 'POST')).toEqual({
      short: '7K4P2MQX',
    });
  });

  it('settles a sheet from the keyboard, then opens the next one', async () => {
    await open(
      'relecture',
      form([
        pupil('u1', 'Colin', { sheet: waiting('s1') }),
        pupil('u2', 'Denis', { sheet: waiting('s2') }),
        pupil('u3', 'Morel', { sheet: waiting('s3', { isOwnFamily: true }) }),
      ]),
    );
    await app.answer('/api/form-sheets/s1', opened('s1'));
    expect(app.text()).toContain('Feuille 1 sur 2');
    await press('Enter');
    app.http.expectNone('/api/form-sheets/s1/answer');
    expect(app.text()).toContain('1 case cochée. Il en faut 2.');

    await press('2', 'Digit2');
    await press('Enter');
    const request = app.http.expectOne('/api/form-sheets/s1/answer');
    expect(request.request.body).toEqual({
      version: 4,
      subjectIds: ['maths', 'physics'],
    });
    request.flush({ success: true, data: null });
    await app.settle();
    await app.answer('/api/form-sheets/s2', opened('s2'));
    expect(app.text()).toContain('Feuille 2 sur 2');
  });

  it('never leaves a pupil without a wish because of a key', async () => {
    await open(
      'relecture',
      form([pupil('u1', 'Colin', { sheet: waiting('s1') })]),
    );
    const blank = opened('s1', { review: ['attached'], pages: [] });
    await app.answer('/api/form-sheets/s1', blank);
    await press('Enter');
    app.http.expectNone('/api/form-sheets/s1/answer');
    await app.click('Laisser sans vœu');
    expect(sent('/api/form-sheets/s1/answer', 'PUT')).toEqual({
      version: 4,
      subjectIds: [],
    });
  });

  it('chooses nothing by itself between a typed answer and the paper', async () => {
    await open(
      'relecture',
      form([pupil('u1', 'Colin', { sheet: waiting('s1') })]),
    );
    const typed = { review: ['versions'], answerIds: ['maths', 'arts'] };
    await app.answer('/api/form-sheets/s1', opened('s1', typed));
    expect(app.text()).toContain('Mathématiques, Arts plastiques');
    await press('Enter');
    app.http.expectNone('/api/form-sheets/s1/answer');
    await app.click('Garder cette réponse');
    await press('Enter');
    expect(sent('/api/form-sheets/s1/answer', 'PUT')).toEqual({
      version: 4,
      subjectIds: ['maths', 'arts'],
    });
  });

  it('comes back to the sheets before the one that was asked', async () => {
    const sheets = ['s1', 's2'].map((id) =>
      pupil(id, id, { sheet: waiting(id) }),
    );
    await open('relecture', form(sheets), [], '?feuille=s2');
    await app.answer('/api/form-sheets/s2', opened('s2'));
    await press('n');
    await app.answer('/api/form-sheets/s1', opened('s1'));
    await press('n');
    await reload(form(sheets));
    expect(app.text()).toContain('2 feuilles restent à relire');
    await app.click('Continuer la relecture');
    await app.answer('/api/form-sheets/s1', opened('s1'));
    expect(app.text()).toContain('Feuille 1 sur 2');
  });

  it('opens a settled sheet to correct it, but not one of the family', async () => {
    const own = { ...SHEET, id: 's2', isOwnFamily: true, answerIds: null };
    await open(
      'relecture',
      form([
        pupil('u1', 'Colin', { sheet: SHEET }),
        pupil('u2', 'Brun', { sheet: own }),
      ]),
      [],
      '?feuille=s2',
    );
    app.http.expectNone('/api/form-sheets/s2');
    expect(app.text()).toContain('Vous n’avez plus rien à relire');
  });

  it('types the answer of a sheet that never came back', async () => {
    const missing = { ...SHEET, state: 'missing', answerIds: null };
    await open('manquantes', form([pupil('u1', 'Colin', { sheet: missing })]));
    await app.click('Saisir la réponse de Colin Lou');
    for (const name of ['Mathématiques', 'Arts plastiques'])
      await app.click(name);
    await app.click('Enregistrer');
    expect(sent('/api/form-sheets/s1/answer', 'PUT')).toEqual({
      version: 4,
      subjectIds: ['maths', 'arts'],
    });
  });

  it('counts the answers that can be read', async () => {
    await open('resultats', form([pupil('u1', 'Colin', { sheet: SHEET })]));
    expect(app.text()).toContain('1 réponse, 2 cases par élève.');
    expect(app.text()).toContain('1 réponse n’est pas dans les vœux.');
  });

  it('asks which wish to keep before it writes those of the paper', async () => {
    await go('/annee/preparer/groupes/voeux?annee=next&niveau=l1');
    await app.answer('/api/levels', LEVELS);
    await app.answer('/api/subjects', []);
    await app.answer('/api/trainings', []);
    const known = { levelId: 'l1', subjectIds: ['arts', 'maths'] };
    await app.answer('/api/years/next/choices', [
      {
        id: 'u1',
        firstName: 'Lou',
        lastName: 'Colin',
        levelId: 'l1',
        formerClass: CLASS,
        nextClass: null,
        optionIds: [],
        choice: known,
      },
    ]);
    await app.answer('/api/years/next/levels/l1/electives', {
      version: 1,
      blocks: 2,
      offers: [],
      plan: null,
    });
    await app.answer('/api/years/next/forms', [LINE]);
    const found = form([
      pupil('u1', 'Colin', { sheet: SHEET, choice: known }),
      pupil('u2', 'Denis', { sheet: { ...SHEET, id: 's2' } }),
    ]);
    await app.answer('/api/forms/f1', found);
    const save = app.button('Enregistrer 1 vœu') as HTMLButtonElement;
    expect(save.disabled).toBeTrue();
    app.element
      .querySelector<HTMLInputElement>('input[type=radio][value=paper]')!
      .click();
    await app.settle();
    expect(save.disabled).toBeFalse();
    save.click();
    await app.settle();
    await app.answer('/api/forms/f1', found);
    expect(sent('/api/forms/f1/choices', 'POST')).toEqual({
      replacedIds: ['u1'],
      keptIds: [],
    });
  });
});
