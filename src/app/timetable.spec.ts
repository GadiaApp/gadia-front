import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp } from './testing';

const PUPIL = {
  ...PAUL,
  roles: ['pupil'],
  actions: ['pupil.identity', 'pupil.record', 'pupil.timetable'],
};
const TEACHER = {
  ...PAUL,
  firstName: 'Hélène',
  roles: ['teacher'],
  actions: ['structure.view', 'timetable.view', 'pupil.timetable'],
};
const ADMIN = {
  ...PAUL,
  roles: ['admin'],
  actions: ['structure.view', 'timetable.view'],
};
const RealDate = Date;
const TUESDAY = new RealDate(2027, 2, 9, 9, 0).getTime();

/** A Tuesday at nine, while the timers go on */
class FixedDate extends RealDate {
  constructor(value: string | number | Date = TUESDAY) {
    super(value);
  }

  static override now() {
    return TUESDAY;
  }
}

const HOURS = [
  [480, 535],
  [535, 590],
  [605, 660],
  [660, 715],
];
const SLOTS = [1, 2, 3, 4, 5].flatMap((weekday) =>
  HOURS.map(([startMinute, endMinute]) => ({
    weekday,
    startMinute,
    endMinute,
    hasBreakAfter: false,
    hasRecessAfter: false,
  })),
);

const lesson = (id: string, slot: number, more: object = {}) => ({
  id,
  date: '2027-03-09',
  startMinute: HOURS[slot][0],
  endMinute: HOURS[slot][1],
  isCancelled: false,
  hasOtherTeachers: false,
  hasOtherRooms: false,
  isRoomOpen: false,
  roomType: null,
  planned: null,
  subject: {
    id: 's1',
    name: 'Français',
    shortName: 'FR',
    colour: 2,
    isGeneric: false,
  },
  groups: [{ id: 'g1', kind: 'class', name: '2de B' }],
  teachers: [{ id: 't1', firstName: 'Hélène', lastName: 'Faure' }],
  replacedTeachers: [],
  rooms: [{ id: 'r1', name: 'B204' }],
  isRoomPending: false,
  isExtra: false,
  title: null,
  note: null,
  isReplaced: false,
  isAway: false,
  ...more,
});

const LESSONS = [
  lesson('a', 1),
  lesson('b', 2, {
    hasOtherTeachers: true,
    teachers: [{ id: 't2', firstName: 'Enzo', lastName: 'Rey' }],
    subject: {
      id: 's2',
      name: 'Mathématiques',
      shortName: 'MA',
      colour: 1,
      isGeneric: false,
    },
  }),
  lesson('c', 3, { isCancelled: true }),
];

const schedule = (lessons: object[], more: object = {}) => ({
  isPublished: true,
  weeks: [{ monday: '2027-03-08', kind: 'a' }],
  slots: SLOTS,
  closures: [],
  lessons,
  duties: [],
  bookings: [],
  next: null,
  ...more,
});

const CHOICES = {
  groups: [
    { id: 'g1', kind: 'class', name: '2de B', classIds: ['g1'] },
    { id: 'g2', kind: 'class', name: '1re C', classIds: ['g2'] },
  ],
  teachers: [
    { id: 't1', firstName: 'Hélène', lastName: 'Faure' },
    { id: 't2', firstName: 'Enzo', lastName: 'Rey' },
  ],
  rooms: [{ id: 'r1', name: 'B204' }],
};

const WEEK = 'from=2027-03-08&to=2027-03-14';
const COMING = '/api/schedules/changes';
const PUPIL_URL = '/api/pupils/p1/schedule';
const EMILE = {
  kind: 'pupil',
  id: 'p1',
  firstName: 'Émile',
  lastName: 'Colin',
  className: '2de B',
};

const changesOf = (owner: object, lessons: object[]) => ({
  from: '2027-03-09',
  to: '2027-03-15',
  schedules: [{ ...owner, lessons }],
});

describe('Timetable', () => {
  let app: TestApp;
  let isWide: boolean;

  beforeEach(() => {
    isWide = true;
    const real = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((query) => {
      const found = real(query);
      return query.includes('48rem')
        ? ({
            matches: isWide,
            addEventListener: () => {},
            removeEventListener: () => {},
          } as unknown as MediaQueryList)
        : found;
    });
    window.Date = FixedDate as DateConstructor;
  });

  afterEach(() => {
    window.Date = RealDate;
  });

  async function open(
    address: string,
    account: object,
    changes: object[] | null = null,
  ) {
    app = new TestApp();
    app.changes = changes ?? [];
    await app.answer('/api/auth/session', account);
    app.changes = changes;
    await TestBed.inject(Router).navigateByUrl(address);
    await app.settle();
  }

  async function openMine(
    lessons: object[],
    more: object = {},
    people: object[] = [EMILE],
    account: object = PUPIL,
  ) {
    await open('/emploi-du-temps', account);
    await app.answer('/api/schedules/mine', { schedules: people });
    await answerPupil(lessons, more);
  }

  async function answerPupil(lessons: object[], more: object = {}) {
    app.http
      .expectOne(`${PUPIL_URL}?${WEEK}`)
      .flush({ success: true, data: schedule(lessons, more) });
    await app.answer(COMING, changesOf(EMILE, lessons));
  }

  const text = () => app.text().replace(/\u00a0/g, ' ');

  async function answerOverview(lessons: object[] = LESSONS) {
    await app.answer('/api/levels', []);
    await app.answer('/api/room-types', []);
    await app.answer('/api/rooms', []);
    app.http
      .match((one) => one.url === '/api/years')
      .forEach((one) => one.flush({ success: true, data: [] }));
    app.http
      .expectOne(`/api/schedules?${WEEK}`)
      .flush({ success: true, data: schedule(lessons) });
    await app.answer('/api/schedules/choices?day=2027-03-08', CHOICES);
  }

  describe('in a calendar', () => {
    const CALENDARS = '/api/account/calendars';
    const ADDRESS = {
      id: 'c1',
      kind: 'pupil',
      personId: 'p1',
      createdAt: '2027-03-01T08:00:00.000Z',
      lastReadAt: null,
    };
    const press = async (name: string) => {
      const found = [
        ...app.element.querySelectorAll<HTMLElement>('button'),
      ].find((one) => one.textContent!.trim() === name);
      if (!found) throw new Error(`No button is named ${name}`);
      found.click();
      await app.settle();
    };

    it('shows a new address once, always encrypted, then removes it', async () => {
      await openMine(LESSONS);
      await press('Dans mon agenda');
      await app.answer(CALENDARS, []);
      await press('Créer l’adresse');
      const request = app.http.expectOne(CALENDARS);
      expect(request.request.body).toEqual({ kind: 'pupil', personId: 'p1' });
      const path = '/api/calendars/secret.ics';
      request.flush({ success: true, data: { path } });
      await app.answer(CALENDARS, [ADDRESS]);
      const field = app.element.querySelector<HTMLInputElement>(
        'ae-copy-field input',
      )!;
      expect(field.value).toBe(location.origin + path);
      expect(app.element.querySelector('a[href^="webcal:"]')).toBeNull();

      await press('Supprimer l’adresse');
      app.http
        .expectOne({ method: 'DELETE', url: `${CALENDARS}/c1` })
        .flush({ success: true, data: null });
      await app.answer(CALENDARS, []);
      expect(app.element.querySelector('ae-copy-field')).toBeNull();
    });

    it('never shows a former address again', async () => {
      await openMine(LESSONS);
      await press('Dans mon agenda');
      const other = { ...ADDRESS, id: 'c2', personId: 'p2' };
      await app.answer(CALENDARS, [other, ADDRESS]);
      expect(text()).toContain('Aucun agenda ne l’a encore lue.');
      expect(app.element.querySelector('ae-copy-field')).toBeNull();
      await press('Créer une autre adresse');
      await app.refuse(CALENDARS, 404, 'E_CALENDAR_NOT_FOUND');
      expect(app.element.querySelector('ae-copy-field')).toBeNull();
    });
  });

  it('shows the week of a pupil, with the changes to come', async () => {
    await openMine(LESSONS);
    expect(app.title()).toBe('Mon emploi du temps');
    expect(text()).toContain('Semaine A, du 8 au 12 mars');
    expect(text()).toContain('2 changements dans les 7 prochains jours');
    expect(text()).toContain('Remplacé par Enzo Rey');
    expect(text()).toContain('Annulé');
    expect(text()).toContain('En ce moment');
    const shown = app.element.querySelectorAll('main ae-schedule-week');
    expect(shown.length).toBe(2);
    expect(shown[1].closest('[data-print]')).not.toBeNull();
  });

  it('shows a detention among the lessons, and never on the printed sheet', async () => {
    const detention = {
      id: 'x',
      date: '2027-03-10',
      startMinute: 1020,
      endMinute: 1080,
      task: 'Exercice 4',
      room: { id: 'r1', name: 'B204' },
    };
    await openMine(LESSONS, { detentions: [detention] });
    const [week, printed] = [
      ...app.element.querySelectorAll('main ae-schedule-week'),
    ].map(({ textContent }) => textContent);
    expect(week?.replace(/\u00a0/g, ' ')).toContain('Retenue, 17 h');
    expect(printed).not.toContain('Retenue');
  });

  it('names no meal before a detention of the evening', async () => {
    isWide = false;
    const detention = {
      id: 'x',
      date: '2027-03-09',
      startMinute: 1095,
      endMinute: 1140,
      task: null,
      room: null,
    };
    await openMine(LESSONS, { detentions: [detention] });
    expect(text()).toContain('Retenue');
    expect(text()).not.toContain('Repas');
  });

  it('asks for the next week, and keeps it in the address', async () => {
    await openMine(LESSONS);
    await app.click('Semaine suivante');
    expect(TestBed.inject(Router).url).toBe('/emploi-du-temps?jour=2027-03-15');
    app.http.expectOne(`${PUPIL_URL}?from=2027-03-15&to=2027-03-21`);
  });

  it('shows one day on a phone, and goes to the next one', async () => {
    isWide = false;
    await openMine(LESSONS);
    expect(app.title()).toBe('Mardi 9 mars');
    expect(text()).toContain('Aujourd’hui, semaine A, de 8 h 55 à 11 h');
    expect(app.element.querySelectorAll('ae-lesson-row').length).toBe(3);
    await app.click('Jour suivant');
    expect(app.title()).toBe('Mercredi 10 mars');
    expect(text()).toContain('Pas de cours ce jour-là');
    app.http.expectNone((one) => one.url === PUPIL_URL);
    await app.click('Aujourd’hui');
    expect(app.title()).toBe('Mardi 9 mars');
  });

  it('goes to the Friday of the week before from a Monday', async () => {
    isWide = false;
    await open('/emploi-du-temps?jour=2027-03-08', PUPIL);
    await app.answer('/api/schedules/mine', { schedules: [EMILE] });
    await answerPupil(LESSONS);
    await app.click('Jour précédent');
    expect(app.title()).toBe('Vendredi 5 mars');
  });

  it('says when nothing is published, and when the holidays end', async () => {
    await openMine([], { isPublished: false });
    expect(text()).toContain('Votre emploi du temps n’est pas encore publié');
    app.element.remove();
    TestBed.resetTestingModule();

    await openMine([], {
      closures: [
        {
          name: 'Vacances de printemps',
          kind: 'holidays',
          startsOn: '2027-03-06',
          endsOn: '2027-03-21',
        },
      ],
      next: lesson('n', 0, { date: '2027-03-22' }),
    });
    expect(text()).toContain('Reprise le lundi 22 mars');
    expect(text()).toContain('Vacances de printemps. Aucun cours d’ici là.');
    expect(text()).toContain('Lundi 22 mars, 8 h');
    await app.click('Voir la semaine de la reprise');
    app.http.expectOne(`${PUPIL_URL}?from=2027-03-22&to=2027-03-28`);
  });

  it('keeps what was read when the connection is lost', async () => {
    await openMine(LESSONS);
    window.dispatchEvent(new Event('online'));
    await app.settle();
    app.http
      .match((one) => one.url === PUPIL_URL)[0]
      .error(new ProgressEvent('error'));
    await app.settle();
    expect(text()).toContain('Hors connexion');
    expect(text()).toContain('Mis à jour aujourd’hui à 9 h');
    expect(text()).toContain('Remplacé par Enzo Rey');
  });

  it('lets a parent go from one child to the other', async () => {
    const lea = { ...EMILE, id: 'p2', firstName: 'Léa', className: '6e A' };
    const guardian = { ...PUPIL, roles: ['guardian'] };
    await openMine(LESSONS, {}, [EMILE, lea], guardian);
    expect(app.title()).toBe('Emploi du temps d’Émile');
    const [, second] = app.element.querySelectorAll<HTMLElement>(
      'ae-child-picker button',
    );
    second.click();
    await app.settle();
    expect(app.title()).toBe('Emploi du temps de Léa');
    expect(app.http.match((one) => one.url.includes('/p2/')).length).toBe(1);
    expect(app.http.match(COMING).length).toBe(1);
    expect(TestBed.inject(Router).url).toBe('/emploi-du-temps?pour=p2');
  });

  it('tells the changes of each child on the home page', async () => {
    await open('/', { ...PUPIL, roles: ['guardian'] }, [
      { ...EMILE, lessons: LESSONS },
      { ...EMILE, id: 'p2', firstName: 'Léa', lessons: [] },
    ]);
    expect(text()).toContain('2 changements dans l’emploi du temps d’Émile');
    expect(text()).toContain('Remplacé par Enzo Rey');
    expect(text()).not.toContain('Léa');
    const card = app.element.querySelector<HTMLElement>('.ae-changes__one')!;
    expect(getComputedStyle(card).display).toBe('flex');
    card.click();
    await app.settle();
    expect(TestBed.inject(Router).url).toBe(
      '/emploi-du-temps?pour=p1&jour=2027-03-09',
    );
  });

  it('says so to a guardian without any access', async () => {
    await open('/emploi-du-temps', { ...PUPIL, roles: ['guardian'] });
    await app.answer('/api/schedules/mine', { schedules: [] });
    expect(text()).toContain('Aucun emploi du temps à afficher');
  });

  it('shows the classes of a teacher, and the pages they can open', async () => {
    await open('/emploi-du-temps', TEACHER);
    await app.answer('/api/schedules/mine', {
      schedules: [{ ...EMILE, kind: 'teacher', id: 't1', className: null }],
    });
    const url = '/api/teachers/t1/schedule';
    app.http
      .expectOne(`${url}?${WEEK}`)
      .flush({ success: true, data: schedule(LESSONS) });
    await app.answer(COMING, changesOf({ kind: 'teacher', id: 't1' }, LESSONS));
    const heading = app.element.querySelector('.ae-schedule__subject');
    expect(heading?.textContent).toBe('2de B');
    const menu = app.element.querySelector('nav')!.textContent!;
    expect(menu).toContain('Mon emploi du temps');
    expect(menu).toContain('Vue d’ensemble');
    const here = app.element.querySelector('nav [aria-current=page]');
    expect(here?.textContent).toContain('Mon emploi du temps');
  });

  it('shows every class, and who is free at an hour', async () => {
    await open('/emploi-du-temps/ensemble', ADMIN);
    await answerOverview();
    expect(text()).toContain('Mardi 9 mars, semaine A');
    const names = () =>
      [...app.element.querySelectorAll('ae-overview-table tbody th')].map(
        (one) => one.textContent?.trim(),
      );
    expect(names()).toEqual(['2de B', '1re C']);
    app.button('Qui est libre à 8\u00a0h\u00a055').click();
    await app.settle();
    expect(text()).toContain('1 classe libre à 8 h 55');
    app.element
      .querySelector<HTMLElement>('search input[type=checkbox]')!
      .click();
    await app.settle();
    expect(names()).toEqual(['1re C']);
  });

  it('goes to the teachers, and opens the week of one of them', async () => {
    await open('/emploi-du-temps/ensemble?par=professeur&vue=semaine', ADMIN);
    await answerOverview();
    expect(text()).toContain('Semaine A, du 8 au 12 mars');
    await app.click('Enzo Rey');
    expect(TestBed.inject(Router).url).toBe('/emploi-du-temps/professeurs/t2');
    await app.answer('/api/schedules/choices?day=2027-03-09', CHOICES);
    await app.answer(
      `/api/teachers/t2/schedule?${WEEK}`,
      schedule([LESSONS[1]]),
    );
    expect(app.title()).toBe('Enzo Rey');
    await app.click('La semaine affichée');
    expect(app.page.print).toHaveBeenCalledTimes(1);
    const sheet = () =>
      app.element
        .querySelector('[data-print]')!
        .textContent!.replace(/\s+/g, ' ');
    expect(sheet()).toContain('du 8 au 12 mars');
    await app.click('L’année, semaine type');
    const { subject, teachers, groups, rooms } = LESSONS[1];
    const usual = (id: string, week: 'a' | 'b', name: string) => ({
      id,
      week,
      teachers,
      groups,
      rooms,
      isRoomPending: false,
      weekday: 2,
      startMinute: 535,
      endMinute: 590,
      subject: { ...subject, name },
    });
    await app.answer('/api/teachers/t2/typical-week', {
      period: { startsOn: '2026-09-01', endsOn: '2027-07-03' },
      slots: SLOTS,
      lessons: [usual('x', 'a', 'Latin'), usual('y', 'b', 'Grec')],
    });
    expect(app.page.print).toHaveBeenCalledTimes(2);
    expect(sheet()).toContain('Emploi du temps de l’année');
    expect(sheet()).toContain('Semaine A');
    const [first, second] = app.element
      .querySelector('[data-print]')!
      .querySelectorAll<HTMLElement>('li');
    expect(parseFloat(second.style.top)).toBe(
      parseFloat(first.style.top) + parseFloat(first.style.height),
    );
    window.dispatchEvent(new Event('afterprint'));
    await app.settle();
    expect(sheet()).toContain('du 8 au 12 mars');
  });

  describe('a lesson that opens', () => {
    const CHANGER = {
      ...ADMIN,
      actions: [...ADMIN.actions, 'timetable.change'],
    };
    const OPEN = '/api/occurrences/a';
    const detailOf = (actions: string[], more: object = {}) => ({
      lesson: {
        ...LESSONS[0],
        version: 4,
        pupilCount: 30,
        hasBegun: false,
        isCalled: false,
        isOuting: false,
        keptRooms: LESSONS[0].rooms,
        ...more,
      },
      actions,
      shownAt: null,
    });
    const panel = () =>
      app.element
        .querySelector('ae-detail-layout :is(dialog, .ae-lookup)')!
        .textContent!.replace(/\s+/g, ' ');

    /** Nobody presses a lesson out of the window: what is shown about it would close at once */
    async function openLesson(account: object) {
      await open('/emploi-du-temps/classes/g1', account);
      await app.answer('/api/schedules/choices?day=2027-03-09', CHOICES);
      await app.answer(`/api/groups/g1/schedule?${WEEK}`, schedule(LESSONS));
      const pressed = app.element.querySelector<HTMLElement>(
        'ae-schedule-week [data-preview]',
      )!;
      pressed.scrollIntoView({ block: 'center' });
      pressed.click();
      await app.settle();
    }

    it('shows what the timetable knows next to it, and asks nothing for a reader', async () => {
      await openLesson(ADMIN);
      app.http.expectNone(OPEN);
      expect(app.element.querySelector('ae-detail-layout dialog')).toBeNull();
      expect(panel()).toContain('Hélène Faure');
      expect(panel()).not.toContain('Changer de salle');
    });

    it('changes the room of that lesson only, then reads the week again', async () => {
      await openLesson(CHANGER);
      await app.answer(OPEN, detailOf(['rooms', 'move', 'cancel']));
      expect(
        app.element.querySelector('ae-detail-layout dialog.ae-modal--side'),
      ).not.toBeNull();
      expect(panel()).toContain('Un changement ne vaut que pour ce cours');
      await app.click('Changer de salle');
      await app.answer(`${OPEN}/rooms`, {
        rooms: [
          { id: 'r1', name: 'B204', capacity: 30, hasRightType: true },
          { id: 'r2', name: 'B205', capacity: 20, hasRightType: true },
        ],
      });
      expect(panel()).toContain('Trop petites');
      app.element
        .querySelector<HTMLElement>('gadia-room-step ae-choice-list input')!
        .click();
      await app.settle();
      expect(text()).toContain('Il manque 10 places pour 30 élèves.');
      await app.click('Choisir quand même cette salle');
      const sent = app.http.expectOne(
        ({ url, method }) => url === `${OPEN}/rooms` && method !== 'GET',
      );
      expect(sent.request.body).toEqual({
        version: 4,
        isUrgent: false,
        roomIds: ['r2'],
        isPending: false,
        until: undefined,
      });
      sent.flush({ success: true, data: { changed: 1, skipped: [] } });
      await app.settle();
      app.http.expectOne(OPEN);
      app.http.expectOne(`/api/groups/g1/schedule?${WEEK}`);
    });

    it('changes the same lesson until a day, and lists where it could not', async () => {
      await openLesson(CHANGER);
      await app.answer(OPEN, detailOf(['rooms']));
      await app.click('Changer de salle');
      const free = { id: 'r2', name: 'B205', capacity: 40, hasRightType: true };
      await app.answer(`${OPEN}/rooms`, { rooms: [free] });
      app.element
        .querySelector<HTMLElement>('gadia-room-step ae-choice-list input')!
        .click();
      [...app.element.querySelectorAll<HTMLElement>('gadia-until-field label')]
        .find((one) => one.textContent!.includes('Jusqu’à une date'))!
        .click();
      await app.settle();
      const save = () =>
        [
          ...app.element.querySelectorAll<HTMLButtonElement>(
            'gadia-room-step button',
          ),
        ].find((one) => one.textContent!.trim() === 'Changer de salle')!;
      expect(save().disabled).toBeTrue();
      const last = app.element.querySelector<HTMLInputElement>(
        'gadia-until-field input[type="date"]',
      )!;
      last.value = '2027-04-06';
      last.dispatchEvent(new Event('input'));
      await app.settle();
      save().click();
      const sent = app.http.expectOne(
        ({ url, method }) => url === `${OPEN}/rooms` && method === 'PUT',
      );
      expect(sent.request.body.until).toBe('2027-04-06');
      const skipped = [{ day: '2027-03-16', reason: 'taken' }];
      sent.flush({ success: true, data: { changed: 4, skipped } });
      await app.settle();
      await app.answer(OPEN, detailOf(['rooms']));
      expect(text()).toContain(
        '1 cours garde sa salle : mardi 16 mars (pris à cette heure).',
      );
    });

    it('keeps the rare actions in a menu', async () => {
      await openLesson(CHANGER);
      const actions = ['rooms', 'teachers', 'move', 'hours', 'join', 'note'];
      await app.answer(OPEN, detailOf([...actions, 'cancel']));
      const menu = app.element.querySelector('ae-detail-layout ae-menu')!;
      expect(menu.querySelectorAll('button').length).toBe(4);
      await app.click('Changer les heures');
      const [, end] = app.element.querySelectorAll<HTMLInputElement>(
        'gadia-hours-step input[type="time"]',
      );
      end.value = '09:30';
      end.dispatchEvent(new Event('input'));
      await app.settle();
      await app.click('Changer les heures');
      const { request } = app.http.expectOne(`${OPEN}/hours`);
      expect(request.body).toEqual({
        version: 4,
        isUrgent: false,
        startMinute: 535,
        endMinute: 570,
      });
    });

    it('lets a teacher write a word on their own lesson, and nothing else', async () => {
      const actions = [...TEACHER.actions, 'lesson.note'];
      await open('/emploi-du-temps', { ...TEACHER, actions });
      await app.answer('/api/schedules/mine', {
        schedules: [{ ...EMILE, kind: 'teacher', id: 't1', className: null }],
      });
      const mine = lesson('a', 1);
      app.http.expectOne(`/api/teachers/t1/schedule?${WEEK}`).flush({
        success: true,
        data: schedule([mine], {
          duties: [
            {
              title: 'Jury',
              startsOn: '2027-03-10',
              startMinute: 840,
              endsOn: '2027-03-10',
              endMinute: 960,
            },
          ],
        }),
      });
      await app.answer(COMING, changesOf({ kind: 'teacher', id: 't1' }, []));
      expect(text()).toContain('Jury : mercredi 10 mars, 14 h à 16 h');
      app.element
        .querySelector<HTMLElement>('ae-schedule-week [data-preview]')!
        .click();
      await app.settle();
      app.http.expectNone(OPEN);
      await app.click('Écrire un mot');
      await app.answer(`${OPEN}/note`, { version: 2, note: null });
      app.type('Mot aux élèves', 'Apporter la blouse');
      await app.settle();
      await app.click('Enregistrer le mot');
      const { request } = app.http.expectOne(
        ({ url, method }) => url === `${OPEN}/note` && method === 'PUT',
      );
      expect(request.body).toEqual({ version: 2, note: 'Apporter la blouse' });
    });

    it('lets a teacher choose the room of their own lesson', async () => {
      const actions = [...TEACHER.actions, 'lesson.note', 'lesson.room'];
      await open('/emploi-du-temps', { ...TEACHER, actions });
      await app.answer('/api/schedules/mine', {
        schedules: [{ ...EMILE, kind: 'teacher', id: 't1', className: null }],
      });
      const mine = { ...lesson('a', 1), roomType: 'Laboratoire', rooms: [] };
      await app.answer(`/api/teachers/t1/schedule?${WEEK}`, schedule([mine]));
      await app.answer(COMING, changesOf({ kind: 'teacher', id: 't1' }, []));
      app.element
        .querySelector<HTMLElement>('ae-schedule-week [data-preview]')!
        .click();
      await app.settle();
      await app.click('Choisir la salle');
      await app.answer(`${OPEN}/room-choice`, {
        version: 2,
        roomType: 'Laboratoire',
        roomId: null,
        rooms: [
          { id: 'l1', name: 'Labo 1', capacity: 24 },
          { id: 'l2', name: 'Labo 2', capacity: null },
        ],
      });
      expect(panel()).not.toContain('urgent');
      app.element
        .querySelectorAll<HTMLInputElement>('ae-choice-list input')[1]
        .click();
      await app.settle();
      await app.click('Enregistrer la salle');
      const { request } = app.http.expectOne(
        ({ url, method }) => url === `${OPEN}/room-choice` && method === 'PUT',
      );
      expect(request.body).toEqual({
        version: 2,
        roomId: 'l2',
        until: undefined,
      });
    });

    it('says why it can no longer be changed', async () => {
      await openLesson(CHANGER);
      await app.answer(OPEN, detailOf([], { hasBegun: true }));
      expect(panel()).toContain('Vous ne pouvez plus le changer.');
    });
  });

  it('refuses the overview to a family, and an unknown room to anybody', async () => {
    await open('/emploi-du-temps/ensemble', PUPIL);
    expect(app.title()).toBe('Accès refusé');
    app.element.remove();
    TestBed.resetTestingModule();

    await open('/emploi-du-temps/salles/old', ADMIN);
    await app.answer('/api/schedules/choices?day=2027-03-09', CHOICES);
    expect(text()).toContain('Cet emploi du temps n’existe pas, ou plus.');
  });
});
