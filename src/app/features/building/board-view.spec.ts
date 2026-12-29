import {
  describeGrid,
  lessonsInConflict,
  listCourses,
  listPlaces,
  listWaiting,
  rankPlaces,
} from './board-view';
import { Board, Choices, DraftBook, Issue, Lesson, Place } from './draft-texts';

const HOURS = [
  [480, 535],
  [535, 590],
  [605, 660],
];
const SLOTS = [1, 2, 3].flatMap((weekday) =>
  HOURS.slice(0, weekday === 3 ? 1 : 3).map(([startMinute, endMinute]) => ({
    weekday,
    startMinute,
    endMinute,
    countedMinutes: 60,
    hasBreakAfter: false,
    hasRecessAfter: false,
    canStartInside: false,
  })),
);

const lesson = (id: string, courseId: string, more: Partial<Lesson> = {}) =>
  ({
    id,
    courseId,
    slotCount: 1,
    countedMinutes: 60,
    weeks: 'all',
    roomTypeId: null,
    canCrossRecess: false,
    needsRoom: true,
    isRoomPending: false,
    weekday: null,
    startMinute: null,
    endMinute: null,
    placedWeek: null,
    isLocked: false,
    version: 1,
    teacherIds: null,
    groupIds: null,
    roomIds: [],
    ...more,
  }) satisfies Lesson;

const MONDAY = { weekday: 1, startMinute: 480, endMinute: 535 };

const course = (
  id: string,
  name: string,
  group: [string, 'class' | 'group', string],
  teacher: [string, string, string],
): Board['courses'][number] => ({
  id,
  subject: { id: `s-${name}`, name, shortName: name.slice(0, 2), colour: 1 },
  groups: [{ id: group[0], kind: group[1], name: group[2] }],
  teachers: [
    {
      id: `${id}-t`,
      teacher: { id: teacher[0], firstName: teacher[1], lastName: teacher[2] },
      startsOn: '2027-09-01',
      endsOn: null,
      weeklyMinutes: null,
    },
  ],
  weeklyMinutes: 120,
  sharesHours: false,
  remainingMinutes: 0,
});

const CHOICES: Choices = {
  groups: [
    { id: 'b', kind: 'class', name: '2de B', classIds: ['b'] },
    { id: 'c', kind: 'class', name: '2de C', classIds: ['c'] },
    { id: 'g', kind: 'group', name: 'Espagnol 1', classIds: ['b', 'c'] },
  ],
  teachers: [],
  rooms: [{ id: 'r1', name: 'B204' }],
};

const makeBook = (lessons: Lesson[], links: Board['links'] = []) =>
  new DraftBook(
    {
      timetable: {
        id: 'v',
        name: 'Version 1',
        startsOn: '2027-09-01',
        endsOn: '2028-07-04',
        state: 'draft',
        version: 1,
      },
      lessons,
      links,
      courses: [
        course('fr', 'Français', ['b', 'class', '2de B'], ['f', 'Ana', 'Roy']),
        course(
          'es',
          'Espagnol',
          ['g', 'group', 'Espagnol 1'],
          ['e', 'Eva', 'Gil'],
        ),
        course('fc', 'Français', ['c', 'class', '2de C'], ['f', 'Ana', 'Roy']),
      ],
    },
    CHOICES,
  );

const busy: Issue = {
  code: 'teacher_busy',
  level: 'conflict',
  targetId: 'f',
  lessonIds: ['1', '3'],
};

const showClass = {
  owner: { kind: 'class' as const, id: 'b' },
  weekdays: [1, 2, 3],
  selectedIds: [],
  inConflict: new Set<string>(),
  exchanges: null,
};

describe('The places of a lesson once the hours are cut', () => {
  it('stop where the next one starts, without those where nothing starts', () => {
    const book = makeBook([lesson('1', 'fr')]);
    const at = (startMinute: number, issues: Issue[] = []): Place => ({
      weekday: 1,
      startMinute,
      endMinute: startMinute + 90,
      week: null,
      state: issues.length ? 'impossible' : 'free',
      issues,
    });
    const inside: Issue = {
      code: 'start',
      level: 'required',
      targetId: null,
      lessonIds: ['1'],
    };
    const places = [at(480), at(510, [inside]), at(535), at(565)];
    const shown = listPlaces(book, places, [1, 2, 3], SLOTS, ['1']);
    const minutes = shown.map(({ from, to }) => [from * 60, to * 60]);
    expect(minutes.map((one) => one.map(Math.round))).toEqual([
      [480, 535],
      [535, 565],
      [565, 590],
    ]);
  });
});

describe('The grid of a draft', () => {
  it('shows the lessons of a class, those of its groups included', () => {
    const book = makeBook(
      [
        lesson('1', 'fr', { ...MONDAY, isLocked: true, roomIds: ['r1'] }),
        lesson('2', 'es', { ...MONDAY, weeks: 'either', placedWeek: 'b' }),
        lesson('3', 'fc', MONDAY),
        lesson('4', 'fr'),
      ],
      [{ id: 'l', kind: 'together', isRequired: true, lessonIds: ['2', '3'] }],
    );
    const inConflict = lessonsInConflict([busy, { ...busy, level: 'wished' }]);
    const courses = listCourses(book, { ...showClass, inConflict });
    expect(courses.map(({ id }) => id)).toEqual(['1', '2']);
    expect(courses[0]).toEqual(
      jasmine.objectContaining({
        day: 0,
        from: 8,
        room: 'B204',
        teacher: 'Ana Roy',
        marks: ['conflict', 'locked'],
        week: undefined,
      }),
    );
    expect(courses[1].marks).toEqual(['linked']);
    expect(courses[1].week).toBe('B');
    const teacher = listCourses(book, {
      ...showClass,
      owner: { kind: 'teacher', id: 'f' },
    });
    expect(teacher.map((one) => one.teacher)).toEqual(['2de B', '2de C']);
  });

  it('says why a place is bad, and puts the best first', () => {
    const book = makeBook([
      lesson('1', 'fr'),
      lesson('2', 'fr', MONDAY),
      lesson('3', 'fc', MONDAY),
    ]);
    const place = (weekday: number, more: Partial<Place> = {}): Place => ({
      ...MONDAY,
      weekday,
      endMinute: 590,
      week: null,
      state: 'free',
      issues: [],
      ...more,
    });
    const places = [
      place(1, { state: 'impossible', issues: [busy] }),
      place(2, {
        state: 'discouraged',
        issues: [
          {
            code: 'subject_day',
            level: 'wished',
            targetId: null,
            lessonIds: ['1'],
          },
        ],
      }),
      place(3),
    ];
    const shown = listPlaces(book, places, [1, 2, 3], SLOTS, ['1']);
    expect(shown[0].conflict).toBe('Ana Roy a déjà 2de C.');
    expect(shown[1].discouraged).toBe(
      'Trop de cours de cette matière ce jour-là.',
    );
    expect(shown[2]).toEqual({ id: '3 480 ', day: 2, from: 8, to: 535 / 60 });
    expect(rankPlaces(book, places, ['1']).map(({ when }) => when)).toEqual([
      'Mercredi 8\u00a0h',
      'Mardi 8\u00a0h',
    ]);
  });

  it('counts what is left to place, half for one week out of two', () => {
    const book = makeBook([
      lesson('1', 'fr', MONDAY),
      lesson('2', 'fr', { weeks: 'either' }),
      lesson('3', 'es', MONDAY),
      lesson('4', 'fc'),
    ]);
    const [french, ...others] = listWaiting(book, showClass.owner);
    expect([french.name, french.minutes, french.total]).toEqual([
      'Français',
      30,
      90,
    ]);
    expect(others).toEqual([]);
  });

  it('closes the end of a short day', () => {
    const grid = describeGrid(SLOTS);
    expect(grid.days.map(({ label }) => label)).toEqual([
      'Lundi',
      'Mardi',
      'Mercredi',
    ]);
    expect(grid.periods.length).toBe(3);
    expect(grid.closures).toEqual([
      { day: 2, from: 535 / 60, to: 11, label: 'Pas de cours' },
    ]);
  });
});
