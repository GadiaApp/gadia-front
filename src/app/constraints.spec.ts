import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp } from './testing';

const MANAGER = {
  ...PAUL,
  roles: ['management'],
  actions: ['structure.view', 'timetable.view', 'timetable.build'],
};
const YEAR = {
  id: 'y1',
  name: '2026-2027',
  startsOn: '2026-09-01',
  endsOn: '2027-07-04',
  state: 'current',
};
const FORMER = {
  ...YEAR,
  id: 'y0',
  name: '2025-2026',
  startsOn: '2025-09-01',
  state: 'over',
};
const TEACHERS = [
  ['t1', 'Hélène', 'Faure', ['Français']],
  ['t2', 'Marc', 'Lemoine', ['Histoire']],
].map(([id, firstName, lastName, subjects]) => ({
  id,
  firstName,
  lastName,
  subjects,
  hasCourse: true,
}));
const RULES = {
  version: 1,
  teachers: TEACHERS,
  groups: [{ id: 'g1', kind: 'class', name: '2de B' }],
  unavailabilities: [] as object[],
  limits: [] as object[],
  subjectLimits: [] as object[],
  gaps: [] as object[],
  lunch: null as object | null,
  travels: [] as object[],
  protectsRecess: false,
  longLessonCount: 0,
};
const SLOTS = [1, 2].flatMap((weekday) =>
  [480, 535].map((startMinute) => ({
    weekday,
    startMinute,
    endMinute: startMinute + 55,
    countedMinutes: 60,
    hasBreakAfter: false,
    hasRecessAfter: false,
  })),
);
const SUBJECTS = ['Anglais', 'Français'].map((name) => ({
  id: name[0],
  name,
  shortName: name.slice(0, 2),
  code: null,
  colour: 1,
  isActive: true,
}));
const SITES = [
  { id: 'n', name: 'Nord', address: null },
  { id: 's', name: 'Sud', address: null },
];
const MONDAY = {
  weekday: 1,
  startMinute: 480,
  endMinute: 535,
  weeks: 'all',
  isRequired: true,
};
const hoursOf = (teacherId: string, more = {}) => ({
  teacherId,
  groupId: null,
  roomId: null,
  ...MONDAY,
  ...more,
});
const LIMIT = {
  audience: 'teacher',
  teacherId: null,
  groupId: null,
  kind: 'day_minutes',
  value: 360,
  isRequired: true,
};
const URL = '/api/years/y1/rules';

describe('The constraints of the timetable', () => {
  let app: TestApp;

  beforeEach(() => {
    app = new TestApp();
  });

  afterEach(() => {
    app.http.verify();
    app.fixture.destroy();
  });

  async function open(rules = RULES) {
    await app.settle();
    await app.answer('/api/auth/session', MANAGER);
    await app.answer('/api/years', [FORMER, YEAR]);
    TestBed.inject(Router).navigateByUrl('/emploi-du-temps/contraintes');
    await app.settle();
    await app.answer('/api/years/y1/timetables', []);
    await app.answer('/api/rooms', []);
    await app.answer('/api/sites', SITES);
    await app.answer('/api/subjects', SUBJECTS);
    await app.answer('/api/years/y1/slots', { version: 1, slots: SLOTS });
    await app.answer('/api/years/y1/weeks', { version: 1, weeks: [] });
    await app.answer(URL, rules);
  }

  const button = (name: string) => {
    const found = [
      ...app.element.querySelectorAll<HTMLElement>('button, [role="tab"]'),
    ].find(
      (one) =>
        one.textContent?.replace(/\s+/g, ' ').trim() === name ||
        one.getAttribute('aria-label') === name,
    );
    if (!found) throw new Error(`No button is named ${name}`);
    return found;
  };
  const isDisabled = (name: string) =>
    (button(name) as HTMLButtonElement).disabled;
  async function press(name: string) {
    button(name).click();
    await app.settle();
  }
  async function pick(label: string, value: string) {
    const field = app.field(label);
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await app.settle();
  }
  const sent = (part: string) => app.http.expectOne(`${URL}/${part}`);

  /** The API keeps the change, then the page reads everything again */
  async function accept(part: string, rules: typeof RULES, result = {}) {
    const request = sent(part);
    const data = { version: rules.version, ...result };
    request.flush({ success: true, data });
    await app.answer(URL, rules);
    return request.request.body;
  }

  it('saves by itself what is painted, all at once', async () => {
    await open();
    expect(app.element.textContent).toContain('Aucune exception');
    await press('Tout le lundi');
    expect(app.text()).toContain('Enregistrement…');
    app.element.querySelector<HTMLElement>('[data-cell="1-0"]')!.click();
    app.http.expectNone(`${URL}/hours`);
    await new Promise((resolve) => setTimeout(resolve, 750));
    const saved = [
      hoursOf('t1', { endMinute: 590 }),
      hoursOf('t1', { weekday: 2 }),
    ];
    const body = await accept('hours', {
      ...RULES,
      version: 2,
      unavailabilities: saved,
    });
    expect(body).toEqual({
      version: 1,
      kind: 'teacher',
      targetIds: ['t1'],
      hours: [
        { ...MONDAY, endMinute: 590 },
        { ...MONDAY, weekday: 2 },
      ],
    });
    expect(app.text()).toContain('Tout est enregistré.');
    expect(app.text()).toContain('2 indisponibilités');
  });

  it('sends what was painted before it shows somebody else', async () => {
    await open();
    app.element.querySelector<HTMLElement>('[data-cell="0-0"]')!.click();
    await app.settle();
    await pick('Pour qui', 't2');
    app.element.querySelector<HTMLElement>('[data-cell="0-1"]')!.click();
    await app.settle();
    await pick('Pour qui', 't1');
    const first = await accept('hours', {
      ...RULES,
      version: 2,
      unavailabilities: [hoursOf('t1')],
    });
    expect(first.targetIds).toEqual(['t1']);
    const second = await accept('hours', {
      ...RULES,
      version: 3,
      unavailabilities: [hoursOf('t1'), hoursOf('t2', { startMinute: 535 })],
    });
    expect(second.targetIds).toEqual(['t2']);
    expect(second.version).toBe(2);
  });

  it('shows again what the school has when a colleague was faster', async () => {
    await open();
    app.element.querySelector<HTMLElement>('[data-cell="0-0"]')!.click();
    await new Promise((resolve) => setTimeout(resolve, 750));
    await app.refuse(`${URL}/hours`, 409, 'E_CHANGED_MEANWHILE');
    await app.answer(URL, { ...RULES, version: 5 });
    expect(app.text()).toContain('Un collègue vient de changer');
    const cell = app.element.querySelector('[data-cell="0-0"]')!;
    expect(cell.getAttribute('aria-pressed')).toBe('false');
  });

  it('gives the same hours to several people', async () => {
    const rules = { ...RULES, unavailabilities: [hoursOf('t1')] };
    await open(rules);
    await press('Appliquer à plusieurs');
    const box = app.field('Marc Lemoine');
    box.click();
    await app.settle();
    expect(app.text()).toContain('1 professeur va changer.');
    await press('Appliquer');
    const body = await accept('hours', { ...rules, version: 2 });
    expect(body).toEqual({
      version: 1,
      kind: 'teacher',
      targetIds: ['t2'],
      hours: [MONDAY],
    });
  });

  it('keeps in the list what is not on a lesson', async () => {
    const evening = { startMinute: 1080, endMinute: 1140 };
    await open({
      ...RULES,
      unavailabilities: [hoursOf('t1'), hoursOf('t1', evening)],
    });
    expect(app.text()).toContain('Une autre indisponibilité');
    app.element.querySelector<HTMLElement>('[data-cell="0-0"]')!.click();
    await app.settle();
    await new Promise((resolve) => setTimeout(resolve, 750));
    const body = await accept('hours', { ...RULES, version: 2 });
    expect(body.hours).toContain({ ...MONDAY, ...evening });
  });

  it('saves the limits of the school, and never a wrong one', async () => {
    await open({ ...RULES, limits: [LIMIT] });
    await press('Limites');
    const name = 'Heures de cours par jour, au plus';
    const field = app.element.querySelector<HTMLInputElement>(
      `input[aria-label="${name}"]`,
    )!;
    expect(field.value).toBe('6');
    field.value = 'x';
    field.dispatchEvent(new Event('input'));
    await app.settle();
    expect(isDisabled('Enregistrer les limites')).toBeTrue();
    expect(app.text()).toContain('À corriger : heures de cours par jour.');
    field.value = '5,5';
    field.dispatchEvent(new Event('input'));
    await app.settle();
    await press('Enregistrer les limites');
    const saved = { ...LIMIT, value: 330 };
    const body = await accept('limits', {
      ...RULES,
      version: 2,
      limits: [saved],
    });
    expect(body).toEqual({
      version: 1,
      audience: 'teacher',
      targetIds: [],
      limits: [{ kind: 'day_minutes', value: 330, isRequired: true }],
    });
    expect(isDisabled('Enregistrer les limites')).toBeTrue();
  });

  it('tells the lessons that are too long before it protects the breaks', async () => {
    await open({ ...RULES, longLessonCount: 2 });
    await press('Limites');
    app.field('Aucun cours ne traverse une récréation').click();
    await app.settle();
    app.http.expectNone(`${URL}/recess`);
    expect(app.text()).toContain('2 séances sont trop longues');
    await press('Les laisser traverser');
    const kept = { ...RULES, version: 2, protectsRecess: true };
    expect(await accept('recess', kept)).toEqual({
      version: 1,
      protectsRecess: true,
      exemptsLongLessons: true,
    });
    expect(app.text()).not.toContain('sont trop longues');
  });

  it('lets one teacher have no limit', async () => {
    await open({ ...RULES, limits: [LIMIT] });
    await press('Limites');
    await press('Ajouter une exception');
    app.field('Hélène Faure').click();
    await app.settle();
    await pick('Heures de cours par jour, au plus', 'none');
    await press('Enregistrer');
    const own = { ...LIMIT, teacherId: 't1', value: null };
    const body = await accept('limits', {
      ...RULES,
      version: 2,
      limits: [LIMIT, own],
    });
    expect(body.targetIds).toEqual(['t1']);
    expect(body.limits).toEqual([
      { kind: 'day_minutes', value: null, isRequired: true },
    ]);
    expect(app.text()).toContain('heures par jour sans limite');
  });

  it('adds a rule about subjects next to the others', async () => {
    const former = {
      subjectId: 'F',
      groupId: null,
      dayLessons: null,
      dayMinutes: 120,
      isRequired: true,
    };
    await open({ ...RULES, subjectLimits: [former] });
    await press('Matières, repas et trajets');
    await press('Ajouter une règle');
    app.field('Français').click();
    await app.settle();
    await press('Ajouter');
    const body = await accept('subjects', { ...RULES, version: 2 });
    expect(body.limits).toEqual([
      { ...former, dayLessons: 1, isRequired: false },
    ]);
  });

  it('saves the meal and the way between two sites', async () => {
    await open();
    await press('Matières, repas et trajets');
    app.field('Garder un temps pour le repas').click();
    await app.settle();
    app.type('Nord et Sud', '15');
    await app.settle();
    await press('Enregistrer');
    const body = await accept('places', { ...RULES, version: 2 });
    expect(body).toEqual({
      version: 1,
      lunch: {
        startMinute: 690,
        endMinute: 840,
        freeMinutes: 45,
        isRequired: true,
      },
      travels: [{ siteId: 'n', otherSiteId: 's', minutes: 15 }],
    });
  });

  it('takes the constraints of the former year', async () => {
    await open();
    await press('Reprendre 2025–2026');
    const body = await accept(
      'copy',
      { ...RULES, version: 2, unavailabilities: [hoursOf('t1')] },
      { copied: 1, teachersLeft: 2 },
    );
    expect(body).toEqual({ version: 1, fromId: 'y0' });
    expect(app.text()).toContain('1 contrainte reprise.');
    expect(app.text()).toContain('2 professeurs n’ont pas encore de cours');
  });
});
