import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp } from './testing';

const MANAGER = {
  ...PAUL,
  roles: ['management'],
  actions: [
    'structure.view',
    'timetable.view',
    'timetable.build',
    'import.run',
  ],
};
const YEAR = {
  id: 'y1',
  name: '2026-2027',
  startsOn: '2026-09-01',
  endsOn: '2027-07-04',
  state: 'current',
};
const VERSION = {
  id: 'v2',
  name: 'Version 2',
  startsOn: '2026-09-01',
  endsOn: '2027-07-04',
  state: 'draft',
  version: 1,
  publishedAt: null,
  publishedBy: null,
  lessonCount: 3,
  unplacedCount: 1,
};
const HOURS = [
  [480, 535],
  [535, 590],
];
const SLOTS = [1, 2].flatMap((weekday) =>
  HOURS.map(([startMinute, endMinute]) => ({
    weekday,
    startMinute,
    endMinute,
    countedMinutes: 60,
    hasBreakAfter: false,
    hasRecessAfter: false,
  })),
);
const CHOICES = {
  groups: [
    { id: 'g1', kind: 'class', name: '2de B', classIds: ['g1'] },
    { id: 'g2', kind: 'class', name: '2de C', classIds: ['g2'] },
  ],
  teachers: [{ id: 't1', firstName: 'Hélène', lastName: 'Faure' }],
  rooms: [
    { id: 'r1', name: 'B204' },
    { id: 'r2', name: 'B205' },
  ],
};

const lesson = (
  id: string,
  courseId: string,
  weekday: number | null,
  more = {},
) => ({
  id,
  courseId,
  slotCount: 1,
  countedMinutes: 60,
  weeks: 'all',
  roomTypeId: null,
  needsRoom: true,
  isRoomPending: false,
  canCrossRecess: false,
  weekday,
  startMinute: weekday ? 480 : null,
  endMinute: weekday ? 535 : null,
  placedWeek: null,
  isLocked: false,
  version: 1,
  teacherIds: null,
  groupIds: null,
  roomIds: ['r1'],
  ...more,
});
const course = (id: string, name: string, groupId: string) => ({
  id,
  subject: { id: `s-${name}`, name, shortName: name.slice(0, 2), colour: 1 },
  groups: [CHOICES.groups.find((one) => one.id === groupId)],
  teachers: [
    {
      id: `${id}t`,
      teacher: CHOICES.teachers[0],
      startsOn: '2026-09-01',
      endsOn: null,
      weeklyMinutes: null,
    },
  ],
  weeklyMinutes: 120,
  sharesHours: false,
  remainingMinutes: 0,
});
const boardOf = (lessons: object[]) => ({
  timetable: VERSION,
  lessons,
  links: [],
  courses: [
    course('c1', 'Français', 'g1'),
    course('c2', 'Histoire', 'g1'),
    course('c3', 'Latin', 'g2'),
  ],
});
const LESSONS = [
  lesson('a', 'c1', null),
  lesson('b', 'c2', 1),
  lesson('c', 'c3', 2),
];
const issue = (code: string, targetId: string, lessonIds: string[]) => ({
  code,
  level: 'conflict',
  targetId,
  lessonIds,
});
const place = (
  weekday: number,
  slot: number,
  state = 'free',
  issues: object[] = [],
) => ({
  weekday,
  startMinute: HOURS[slot][0],
  endMinute: HOURS[slot][1],
  week: null,
  state,
  issues,
});
const PLACES = [
  place(1, 0, 'impossible', [issue('pupils_busy', 'g1', ['a', 'b'])]),
  place(1, 1),
  place(2, 0, 'impossible', [issue('teacher_busy', 't1', ['a', 'c'])]),
  place(2, 1, 'impossible', [issue('room_busy', 'r1', ['a', 'c'])]),
];

describe('Building a timetable', () => {
  let app: TestApp;

  async function open(versions: object[] = [VERSION]) {
    app = new TestApp();
    await app.answer('/api/auth/session', MANAGER);
    await TestBed.inject(Router).navigateByUrl('/emploi-du-temps/construire');
    await app.settle();
    await app.answer('/api/years', [YEAR]);
    await app.answer('/api/years/y1/timetables', versions);
  }

  async function answerDraft(lessons = LESSONS, issues: object[] = []) {
    for (const [url, data] of [
      ['/api/timetables/v2/lessons', boardOf(lessons)],
      ['/api/timetables/v2/issues', issues],
    ] as const)
      app.http.expectOne(url).flush({ success: true, data });
    await app.settle();
  }

  async function openDraft(issues: object[] = []) {
    await open();
    await app.answer('/api/schedules/choices', CHOICES);
    await app.answer('/api/years/y1/slots', { version: 1, slots: SLOTS });
    await answerDraft(LESSONS, issues);
  }

  const buttons = () => [
    ...app.element.querySelectorAll<HTMLButtonElement>('button'),
  ];
  async function press(text: string) {
    buttons()
      .find((one) => one.textContent!.replace(/\s+/g, ' ').includes(text))!
      .click();
    await app.settle();
  }
  const moves = () =>
    app.http.expectOne('/api/timetables/v2/moves').request.body.moves;

  it('proposes to prepare a version when there is no draft', async () => {
    await open([
      {
        ...VERSION,
        id: 'v1',
        name: 'Rentrée',
        state: 'published',
        endsOn: '2027-01-03',
      },
      {
        ...VERSION,
        state: 'published',
        startsOn: '2027-01-04',
      },
    ]);
    expect(app.element.textContent).toContain('Aucun brouillon');
    await press('Préparer une version');
    const link = app.element.querySelector('a[href="/classes/importer"]');
    expect(link?.textContent).toContain('Importer un fichier');
    await press('Créer ce brouillon');
    const { request } = app.http.expectOne('/api/years/y1/timetables');
    expect(request.body).toEqual({
      name: 'Version 3',
      fromId: 'v2',
      keepsPlaces: true,
    });
  });

  it('copies the lessons of a version without their places', async () => {
    await open([{ ...VERSION, id: 'v1', state: 'published' }]);
    await press('Préparer une version');
    const choices = [
      ...app.element.querySelectorAll<HTMLElement>('ae-radio-group label'),
    ];
    choices
      .find(({ textContent }) => textContent?.includes('seulement'))!
      .click();
    await app.settle();
    await press('Créer ce brouillon');
    const { request } = app.http.expectOne('/api/years/y1/timetables');
    expect(request.body).toEqual({
      name: 'Version 2',
      fromId: 'v1',
      keepsPlaces: false,
    });
  });

  it('places a lesson, then takes it back', async () => {
    await openDraft();
    expect(app.element.textContent).toContain('1 h sur 1 h à placer');
    await press('2de B Hélène Faure');
    await app.answer('/api/lessons/a/places', PLACES);
    const ranked = app.element.querySelector('ae-ranked-places')!;
    expect(ranked.textContent).toContain('Tout le monde est disponible.');
    expect(ranked.textContent).not.toContain('Hélène Faure a déjà');
    ranked.querySelector('button')!.click();
    const sent = app.http.expectOne('/api/timetables/v2/moves');
    expect(sent.request.body.moves).toEqual([
      {
        id: 'a',
        version: 1,
        place: { weekday: 1, startMinute: 535 },
        roomIds: ['r1'],
      },
    ]);
    sent.flush({ success: true, data: { lessons: [], issues: [] } });
    const after = lesson('a', 'c1', 1, {
      startMinute: 535,
      endMinute: 590,
      version: 2,
    });
    await answerDraft([after, ...LESSONS.slice(1)]);
    await press('Annuler');
    expect(moves()).toEqual([
      { id: 'a', version: 2, place: null, roomIds: ['r1'] },
    ]);
  });

  it('asks before a conflict', async () => {
    await openDraft();
    await press('2de B Hélène Faure');
    await app.answer('/api/lessons/a/places', PLACES);
    await press('Hélène Faure a déjà 2de C.');
    app.http.expectNone('/api/timetables/v2/moves');
    await press('Placer quand même');
    expect(moves()[0].place).toEqual({ weekday: 2, startMinute: 480 });
  });

  it('lets the person choose another room when theirs is taken', async () => {
    await openDraft();
    await press('2de B Hélène Faure');
    await app.answer('/api/lessons/a/places', PLACES);
    await press('La salle B204 est prise par 2de C.');
    const request = app.http.expectOne((one) =>
      one.url.includes('/api/lessons/a/rooms'),
    );
    request.flush({ success: true, data: { roomIds: ['r2'] } });
    await app.settle();
    app.http.expectNone('/api/timetables/v2/moves');
    const select = [...app.element.querySelectorAll('select')].find((one) =>
      one.textContent!.includes('Ne pas changer'),
    )!;
    select.value = 'r2';
    select.dispatchEvent(new Event('change'));
    await app.settle();
    await press('Placer ici');
    expect(moves()[0].roomIds).toEqual(['r2']);
  });

  it('lists the conflicts and opens the week where one is', async () => {
    await openDraft([issue('teacher_busy', 't1', ['c', 'b'])]);
    await press('1 conflit');
    expect(app.element.textContent).toContain('Hélène Faure a déjà 2de B.');
    await press('Voir la séance');
    expect(TestBed.inject(Router).url).toContain('qui=g2');
    expect(app.element.querySelector('h2')!.textContent).toContain('Latin');
  });

  it('reads the draft again when a colleague changed it', async () => {
    await openDraft();
    await press('2de B Hélène Faure');
    await app.answer('/api/lessons/a/places', PLACES);
    app.element
      .querySelector<HTMLButtonElement>('ae-ranked-places button')!
      .click();
    await app.refuse('/api/timetables/v2/moves', 409, 'E_CHANGED_MEANWHILE');
    expect(app.element.textContent).toContain('Un collègue vient de modifier');
    await answerDraft();
  });

  describe('Publishing', () => {
    const CHECK = '/api/timetables/v2/publication';
    const clash = {
      ...issue('teacher_busy', 't1', ['b', 'c']),
      agreement: null as object | null,
    };
    const change = {
      occurrenceId: 'o1',
      courseId: 'c1',
      heldOn: '2027-03-09',
      startMinute: 480,
      endMinute: 535,
      isCancelled: true,
      isMoved: false,
      title: null,
    };
    const at = (weekday: number) => ({
      weekday,
      startMinute: 480,
      endMinute: 535,
      week: null,
      roomIds: ['r1'],
    });
    const REPORT = {
      digest: 'abc',
      startsOn: '2027-01-04',
      endsOn: '2027-07-04',
      differences: {
        lessons: [
          {
            kind: 'moved',
            courseId: 'c2',
            groupIds: ['g1'],
            before: at(1),
            after: at(2),
          },
          {
            kind: 'added',
            courseId: 'c3',
            groupIds: ['g2'],
            before: null,
            after: at(2),
          },
          {
            kind: 'added',
            courseId: 'c1',
            groupIds: ['g1'],
            before: null,
            after: at(1),
          },
        ],
        pupilCount: 60,
        teacherCount: 1,
      },
      replaced: [{ id: 'v1', name: 'Rentrée', endsOn: '2027-01-03' }],
      unplacedIds: ['a'],
      issues: [clash],
      keptChanges: [],
      lostChanges: [change],
      troubledChanges: [
        {
          ...change,
          occurrenceId: 'o2',
          courseId: null,
          title: 'Devoir commun',
          isCancelled: false,
          codes: ['pupils_busy'],
        },
      ],
    };

    async function openPublish() {
      app = new TestApp();
      await app.answer('/api/auth/session', MANAGER);
      await TestBed.inject(Router).navigateByUrl(
        '/emploi-du-temps/construire/publier?version=v2',
      );
      await app.settle();
      await app.answer('/api/years', [YEAR]);
      await app.answer('/api/years/y1/timetables', [VERSION]);
    }

    const answerCheck = async (report: object) => {
      await app.answer('/api/timetables/v2/lessons', boardOf(LESSONS));
      await app.answer('/api/schedules/choices', CHOICES);
      await app.answer(CHECK, report);
    };
    const text = () => app.element.textContent!.replace(/\s+/g, ' ');
    const publishButton = () =>
      buttons().find((one) => one.textContent!.trim() === 'Publier')!;
    const tick = async (label: string) => {
      const box = [...app.element.querySelectorAll('ae-checkbox')].find((one) =>
        one.textContent!.includes(label),
      )!;
      box.querySelector('input')!.click();
      await app.settle();
    };

    it('waits until everything has been decided', async () => {
      await openPublish();
      await answerCheck(REPORT);
      expect(text()).toContain(
        'Rentrée reste en place jusqu’au 3 janvier 2027.',
      );
      expect(text()).toContain('2 séances ajoutées et 1 séance déplacée.');
      expect(text()).toContain('60 élèves et 1 professeur.');
      expect(text()).toContain(
        'mardi 9 mars à 8\u00a0h : annulé'.replace('\u00a0', ' '),
      );
      expect(text()).toContain(
        'Devoir commun, cours ajouté, mardi 9 mars à 8\u00a0h'.replace(
          '\u00a0',
          ' ',
        ),
      );
      expect(publishButton().disabled).toBeTrue();
      await press('Accepter ce conflit');
      const agreement = app.http.expectOne('/api/timetables/v2/agreements');
      expect(agreement.request.body.conflicts).toEqual([
        { code: 'teacher_busy', targetId: 't1', lessonIds: ['b', 'c'] },
      ]);
      agreement.flush({ success: true, data: null });
      const accepted = {
        id: 'k1',
        acceptedBy: { id: 'p1', firstName: 'Jade', lastName: 'Brun' },
        acceptedAt: '2026-12-27T10:00:00.000Z',
      };
      await answerCheck({
        ...REPORT,
        issues: [{ ...clash, agreement: accepted }],
      });
      expect(text()).toContain('Accepté par Jade Brun');
      await tick('Publier sans cette séance');
      expect(publishButton().disabled).toBeTrue();
      await tick('J’ai lu cette liste');
      expect(publishButton().disabled).toBeFalse();
      publishButton().click();
      const sent = app.http.expectOne(
        ({ url, method }) => url === CHECK && method === 'POST',
      );
      expect(sent.request.body).toEqual({
        digest: 'abc',
        isUrgent: false,
      });
      sent.flush({ success: true, data: null });
      await app.settle();
      expect(text()).toContain('Version 2 est publiée');
    });

    it('lets the dates be changed when the check is refused', async () => {
      await openPublish();
      app.http.expectOne('/api/timetables/v2/lessons');
      app.http.expectOne('/api/schedules/choices');
      await app.refuse(CHECK, 409, 'E_TIMETABLE_OVER');
      expect(text()).toContain('Le dernier jour de cette version est passé.');
      expect(publishButton()).toBeUndefined();
      await press('Enregistrer les dates');
      const { request } = app.http.expectOne('/api/timetables/v2');
      expect(request.body).toEqual({
        version: 1,
        startsOn: '2026-09-01',
        endsOn: '2027-07-04',
      });
    });
  });

  describe('Sharing the hours of a course', () => {
    const LINK = {
      id: 'k',
      kind: 'different_days',
      isRequired: false,
      lessonIds: ['b', 'd'],
    };
    const FOUR = [...LESSONS, lesson('d', 'c2', null)];

    async function openLessons(address = '') {
      app = new TestApp();
      await app.answer('/api/auth/session', MANAGER);
      await TestBed.inject(Router).navigateByUrl(
        `/emploi-du-temps/seances${address}`,
      );
      await app.settle();
      await app.answer('/api/room-types', [{ id: 'lab', name: 'Laboratoire' }]);
      await app.answer('/api/years', [YEAR]);
      await app.answer('/api/years/y1/timetables', [VERSION]);
      await app.answer('/api/schedules/choices', CHOICES);
      await app.answer('/api/years/y1/slots', { version: 1, slots: SLOTS });
      app.http.expectOne('/api/timetables/v2/lessons').flush({
        success: true,
        data: { ...boardOf(FOUR), links: [LINK] },
      });
      await app.answer('/api/timetables/v2/issues', []);
    }
    const text = () => app.element.textContent!.replace(/\s+/g, ' ');
    const change = async (label: string, value: string) => {
      const select = app.element.querySelector<HTMLSelectElement>(
        `select[aria-label="${label}"]`,
      )!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
      await app.settle();
    };

    it('says what is left, and asks before it erases lessons', async () => {
      await openLessons();
      expect(text()).toContain('2 enseignements à compléter');
      expect(text()).toContain('Il reste 1 h à répartir sur 2 h');
      await press('1 × 2 h');
      app.http.expectNone(({ method }) => method === 'POST');
      await press('Remplacer');
      const { request } = app.http.expectOne(({ method }) => method === 'POST');
      expect(request.body).toEqual({
        courseIds: ['c1'],
        isReplacing: true,
        lessons: [
          { count: 1, slotCount: 2, countedMinutes: 120, weeks: 'all' },
        ],
      });
    });

    it('changes a lesson and says when it loses its place', async () => {
      await openLessons('?enseignement=c2');
      expect(text()).toContain('Tout est réparti');
      expect(text()).toContain('Des jours différents, souhaité');
      await change('Durée', '2');
      const sent = app.http.expectOne('/api/lessons/b');
      expect(sent.request.body).toEqual({
        version: 1,
        slotCount: 2,
        countedMinutes: 120,
      });
      sent.flush({ success: true, data: { isUnplaced: true } });
      await answerDraft();
      expect(text()).toContain('Elle retourne dans « À placer ».');
    });

    it('tells a lesson without any room from one that takes any', async () => {
      await openLessons('?enseignement=c2');
      await change('Type de salle', 'none');
      const without = app.http.expectOne('/api/lessons/b');
      expect(without.request.body).toEqual({ version: 1, needsRoom: false });
      without.flush({ success: true, data: { isUnplaced: false } });
      await answerDraft();
      await change('Type de salle', 'lab');
      expect(app.http.expectOne('/api/lessons/b').request.body).toEqual({
        version: 1,
        needsRoom: true,
        roomTypeId: 'lab',
      });
    });

    it('links lessons in the order they are chosen', async () => {
      await openLessons('?enseignement=c2');
      await press('Ajouter un lien');
      const boxes = () => [
        ...app.element.querySelectorAll<HTMLInputElement>(
          'gadia-link-drawer fieldset input',
        ),
      ];
      boxes()[1].click();
      await app.settle();
      boxes()[0].click();
      await app.settle();
      await press('Ajouter ce lien');
      const { request } = app.http.expectOne('/api/timetables/v2/links');
      expect(request.body).toEqual({
        kind: 'together',
        isRequired: true,
        lessonIds: ['d', 'b'],
      });
    });
  });
});
