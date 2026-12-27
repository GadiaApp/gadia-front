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
    },
  ],
  weeklyMinutes: 120,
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
    await open([{ ...VERSION, state: 'published' }]);
    expect(app.element.textContent).toContain('Aucun brouillon');
    await press('Préparer une version');
    await press('Créer ce brouillon');
    const { request } = app.http.expectOne('/api/years/y1/timetables');
    expect(request.body).toEqual({ name: 'Version 2', fromId: 'v2' });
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
});
