import { fillHours, isFreeAt, listRows, showFree } from './overview-rows';
import { listBookedTimes } from './room-bookings';
import {
  addDays,
  changeOf,
  changesOf,
  closedTimes,
  daysOf,
  describeHours,
  describeWeek,
  headingOf,
  Lesson,
  lessonAfter,
  listChanges,
  listDay,
  momentsOf,
  mondayOf,
  readDay,
  Schedule,
  showWeek,
} from './schedule';

const HOURS = [
  [480, 535],
  [535, 590],
  [605, 660],
  [660, 715],
  [780, 835],
  [835, 890],
];
const slotsOn = (weekday: number, count = HOURS.length) =>
  HOURS.slice(0, count).map(([startMinute, endMinute]) => ({
    weekday,
    startMinute,
    endMinute,
    hasBreakAfter: false,
    hasRecessAfter: false,
  }));

const lesson = (id: string, more: Partial<Lesson> = {}): Lesson => ({
  id,
  date: '2027-03-09',
  startMinute: 480,
  endMinute: 535,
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

const schedule = (more: Partial<Schedule> = {}): Schedule => ({
  isPublished: true,
  weeks: [{ monday: '2027-03-08', kind: 'a' }],
  slots: [
    ...[1, 2, 4, 5].flatMap((weekday) => slotsOn(weekday)),
    ...slotsOn(3, 4),
  ],
  closures: [],
  lessons: [],
  duties: [],
  bookings: [],
  next: null,
  ...more,
});

const plainText = (text: string | undefined) => text?.replace(/\u00a0/g, ' ');

describe('Days of a timetable', () => {
  it('finds the Monday of any day, a Sunday and a change of month included', () => {
    expect(mondayOf('2027-03-08')).toBe('2027-03-08');
    expect(mondayOf('2027-03-14')).toBe('2027-03-08');
    expect(mondayOf('2027-05-01')).toBe('2027-04-26');
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
  });

  it('only takes a real day from an address', () => {
    expect(readDay('2027-03-09')).toBe('2027-03-09');
    expect(readDay('2027-13-40')).toBeUndefined();
    expect(readDay('demain')).toBeUndefined();
    expect(readDay(undefined)).toBeUndefined();
  });

  it('names a week with its letter, when there is one', () => {
    expect(describeWeek(schedule(), '2027-03-08')).toBe(
      'Semaine A, du 8 au 12 mars',
    );
    expect(describeWeek(schedule(), '2027-03-29')).toBe(
      'Semaine du 29 mars au 2 avril',
    );
  });

  it('adds a Saturday that has a lesson', () => {
    const own = schedule({ lessons: [lesson('a', { date: '2027-03-13' })] });
    expect(daysOf(own, '2027-03-08').at(-1)).toBe('2027-03-13');
    expect(daysOf(schedule({ slots: [] }), '2027-03-08').length).toBe(5);
  });
});

describe('A lesson', () => {
  const textOf = (one: Lesson, owner: 'pupil' | 'teacher' = 'pupil') =>
    plainText(changeOf(one, owner)?.alone);

  it('says each change in full, and nothing for a usual one', () => {
    expect(textOf(lesson('a'))).toBeUndefined();
    expect(textOf(lesson('a', { hasOtherRooms: true }))).toBe(
      'Salle changée : B204',
    );
    const away = lesson('a', { isAway: true });
    expect(textOf(away)).toBe('Votre classe est en sortie');
    const replaced = lesson('a', { hasOtherTeachers: true });
    expect(textOf(replaced)).toBe('Remplacé par Hélène Faure');
    expect(textOf(replaced, 'teacher')).toBe('Remplacement');
    expect(textOf({ ...replaced, teachers: [] })).toBe('Sans professeur');
    expect(textOf({ ...replaced, isCancelled: true })).toBe('Annulé');
  });

  it('says where a moved one was', () => {
    const planned = { startMinute: 605, endMinute: 660 };
    expect(
      textOf(lesson('a', { planned: { date: '2027-03-09', ...planned } })),
    ).toBe('Cours déplacé, prévu de 10 h 05 à 11 h');
    expect(
      textOf(lesson('a', { planned: { date: '2027-03-11', ...planned } })),
    ).toBe('Cours déplacé, prévu jeudi 11 mars de 10 h 05 à 11 h');
  });

  it('shows the class to a teacher, and the teacher to a pupil', () => {
    expect(headingOf(lesson('a'), 'teacher')).toEqual({
      subject: '2de B',
      detail: 'Français',
    });
    expect(headingOf(lesson('a'), 'pupil')).toEqual({
      subject: 'Français',
      detail: 'Hélène Faure',
    });
    expect(headingOf(lesson('a', { teachers: [] }), 'pupil').detail).toBe(
      'Professeur à venir',
    );
    expect(headingOf(lesson('a'), 'room').detail).toBe('2de B, Hélène Faure');
  });

  it('does not say the name of a substitute twice', () => {
    const replaced = lesson('a', { hasOtherTeachers: true });
    expect(headingOf(replaced, 'pupil').detail).toBeUndefined();
    expect(headingOf(replaced, 'group').detail).toBeUndefined();
    expect(headingOf(replaced, 'room').detail).toBe('2de B');
  });

  it('is the one of now until its last minute, never when it is cancelled', () => {
    const own = [
      lesson('a'),
      lesson('b', { startMinute: 535, endMinute: 590, isCancelled: true }),
      lesson('c', { startMinute: 605, endMinute: 660 }),
    ];
    const at = (minute: number, day = '2027-03-09') => [
      ...momentsOf(own, { day, minute }),
    ];
    expect(at(480)).toEqual([
      ['c', 'next'],
      ['a', 'now'],
    ]);
    expect(at(535)).toEqual([['c', 'next']]);
    expect(at(660)).toEqual([]);
    expect(at(500, '2027-03-10')).toEqual([]);
  });
});

describe('A week', () => {
  it('closes a half day, a holiday, but never a time with a lesson', () => {
    const own = schedule({
      closures: [
        {
          name: 'Lundi férié',
          kind: 'public_holiday',
          startsOn: '2027-03-08',
          endsOn: '2027-03-08',
        },
      ],
    });
    const days = daysOf(own, '2027-03-08');
    expect(closedTimes(own, days)).toEqual([
      { day: 0, from: 8, to: 890 / 60, label: 'Lundi férié' },
      {
        day: 2,
        from: 715 / 60,
        to: 890 / 60,
        label: 'Pas de cours le mercredi après-midi',
      },
    ]);
    const afternoon = { date: '2027-03-10', startMinute: 780, endMinute: 835 };
    const busy = { ...own, lessons: [lesson('a', afternoon)] };
    expect(closedTimes(busy, days).map(({ day }) => day)).toEqual([0]);
  });

  it('puts the breaks between the hours, and tells which day is today', () => {
    const now = { day: '2027-03-09', minute: 500 };
    const week = showWeek(schedule(), 'pupil', '2027-03-08', now);
    expect(week.breaks.length).toBe(2);
    expect(week.today).toBe(1);
    const later = showWeek(schedule(), 'pupil', '2027-03-15', now);
    expect(later.today).toBeUndefined();
  });
});

describe('A day, on a phone', () => {
  const now = { day: '2027-03-08', minute: 0 };

  it('shows the meal and the holes, not the way between two rooms', () => {
    const lines = listDay(
      [
        lesson('a', { startMinute: 480, endMinute: 535 }),
        lesson('b', { startMinute: 605, endMinute: 660 }),
        lesson('c', { startMinute: 660, endMinute: 715 }),
        lesson('d', { startMinute: 780, endMinute: 835 }),
      ],
      'pupil',
      '2027-03-09',
      now,
    );
    expect(
      lines.map((line) =>
        line.kind === 'lesson'
          ? line.lesson.id
          : line.pause.isMeal
            ? 'meal'
            : 'hole',
      ),
    ).toEqual(['a', 'hole', 'b', 'c', 'meal', 'd']);
  });

  it('says when it starts and ends, without the cancelled lessons', () => {
    const own = [
      lesson('a', { isCancelled: true }),
      lesson('b', { startMinute: 535, endMinute: 590 }),
    ];
    expect(plainText(describeHours(own, '2027-03-09'))).toBe(
      'de 8 h 55 à 9 h 50',
    );
    expect(describeHours([own[0]], '2027-03-09')).toBe('');
  });

  it('finds the next lesson in the week, or else after it', () => {
    const next = lesson('later', { date: '2027-03-15' });
    const own = [
      lesson('a', { date: '2027-03-10', isCancelled: true }),
      lesson('b', { date: '2027-03-11' }),
    ];
    const week = schedule({ lessons: own, next });
    expect(lessonAfter(week, '2027-03-09')?.id).toBe('b');
    expect(lessonAfter(week, '2027-03-13')?.id).toBe('later');
  });

  it('tells a teacher who gives the lesson instead', () => {
    const given = lesson('a', {
      hasOtherTeachers: true,
      replacedTeachers: [{ id: 'me', firstName: 'Paul', lastName: 'Roy' }],
    });
    const at = { day: '2027-03-09', minute: 0 };
    const textFor = (id: string) =>
      listChanges([given], 'teacher', at, id)[0].changes[0].text;
    expect(textFor('me')).toBe('Cours donné par Hélène Faure');
    expect(textFor('t1')).toBe('Remplacement');
  });

  it('leaves out the lessons of a class that is out', () => {
    const own = [
      lesson('a', { isAway: true }),
      lesson('b', { startMinute: 605, endMinute: 660 }),
    ];
    const at = { day: '2027-03-09', minute: 400 };
    expect(momentsOf(own, at).get('b')).toBe('next');
    expect(plainText(describeHours(own, '2027-03-09'))).toBe(
      'de 10 h 05 à 11 h',
    );
  });

  it('only lists the changes to come', () => {
    const own = [
      lesson('over', { isCancelled: true }),
      lesson('usual', { startMinute: 605, endMinute: 660 }),
      lesson('b', { date: '2027-03-11', hasOtherRooms: true }),
    ];
    const at = { day: '2027-03-09', minute: 535 };
    const [change, ...others] = listChanges(own, 'pupil', at);
    expect(others).toEqual([]);
    expect([change.weekday, change.date, change.month]).toEqual([
      'Jeu',
      '11',
      'mars',
    ]);
    expect(plainText(change.hour)).toBe('8 h');
    expect(change.changes[0].text).toBe('Salle changée : B204');
  });
});

describe('The overview', () => {
  const hours = slotsOn(2);

  it('gives one cell to the lessons of the same time, as long as they last', () => {
    const cells = fillHours(
      [
        lesson('a', { startMinute: 535, endMinute: 660 }),
        lesson('b', { startMinute: 605, endMinute: 660 }),
        lesson('c', { startMinute: 780, endMinute: 835 }),
      ],
      hours,
      'group',
    );
    expect(cells.map(({ columns = 1 }) => columns)).toEqual([1, 2, 1, 1, 1]);
    expect(cells.map(({ courses }) => courses.length)).toEqual([0, 2, 0, 1, 0]);
  });

  it('places a lesson at its real time, and leaves the recess empty', () => {
    const [short, second] = fillHours(
      [
        lesson('a', { startMinute: 480, endMinute: 535 }),
        lesson('b', { startMinute: 535, endMinute: 570 }),
        lesson('c', { startMinute: 570, endMinute: 590 }),
      ],
      hours,
      'group',
    ).map(({ courses }) => courses.map(({ from, to }) => ({ from, to })));
    expect(short).toEqual([{ from: 0, to: 1 }]);
    expect(second).toEqual([
      { from: 0, to: 0.5 },
      { from: 0.5, to: 55 / 70 },
    ]);
  });

  it('does not stretch a column over the lunch', () => {
    const long = [
      { startMinute: 660, endMinute: 720 },
      { startMinute: 810, endMinute: 870 },
    ];
    const [cell] = fillHours(
      [lesson('a', { startMinute: 660, endMinute: 690 })],
      long,
      'group',
    );
    expect(cell.courses[0]).toEqual(
      jasmine.objectContaining({ from: 0, to: 0.5 }),
    );
  });

  it('keeps a lesson that no longer fits any hour', () => {
    const late = lesson('a', { startMinute: 1080, endMinute: 1135 });
    const cells = fillHours([late], hours, 'group');
    expect(cells.length).toBe(6);
    expect(cells[5].courses.length).toBe(1);
    expect(cells[5].courses[0].from).toBeUndefined();
  });

  it('gives a lesson of a group to each of its classes', () => {
    const groups = [
      { id: 'c1', kind: 'class' as const, name: '2de A', classIds: ['c1'] },
      { id: 'c2', kind: 'class' as const, name: '2de B', classIds: ['c2'] },
      {
        id: 'g',
        kind: 'group' as const,
        name: 'Espagnol',
        classIds: ['c1', 'c2'],
      },
    ];
    const own = schedule({
      lessons: [
        lesson('a', { groups: [{ id: 'g', kind: 'group', name: 'Espagnol' }] }),
      ],
    });
    const choices = { groups, teachers: [], rooms: [] };
    const rows = listRows(own, choices, 'group', ['2027-03-09']);
    expect(rows.map(({ label }) => label)).toEqual(['2de A', '2de B']);
    for (const { slots } of rows) expect(slots[0].courses.length).toBe(1);
  });

  it('shows a booked room, which is not free then', () => {
    const room = { id: 'r1', name: 'B204' };
    const booking = {
      id: 'k',
      kind: 'booking' as const,
      title: 'Exposés',
      room,
      startsOn: '2027-03-09',
      startMinute: 535,
      endsOn: '2027-03-09',
      endMinute: 590,
    };
    const own = schedule({ lessons: [], bookings: [booking] });
    const rooms = [room, { id: 'r2', name: 'B205' }];
    const choices = { groups: [], teachers: [], rooms };
    const days = ['2027-03-09'];
    const [kept, free] = listRows(own, choices, 'room', days);
    expect(kept.slots[1].courses[0].subject).toBe('Exposés');
    expect([isFreeAt(kept, 0), isFreeAt(kept, 1)]).toEqual([true, false]);
    expect(isFreeAt(free, 1)).toBeTrue();
  });

  it('keeps a closed room the whole of the days in between', () => {
    const closure = {
      id: 'k',
      kind: 'closure' as const,
      title: 'Travaux',
      room: { id: 'r1', name: 'B204' },
      startsOn: '2027-03-08',
      startMinute: 600,
      endsOn: '2027-03-10',
      endMinute: 700,
    };
    const own = schedule({ bookings: [closure] });
    const days = ['2027-03-08', '2027-03-09', '2027-03-10'];
    const times = listBookedTimes(own, days);
    const last = Math.max(...slotsOn(2).map(({ endMinute }) => endMinute));
    expect(times.map((one) => [one.startMinute, one.endMinute])).toEqual([
      [600, last],
      [480, last],
      [480, 700],
    ]);
  });

  it('counts a cancelled lesson as a free hour', () => {
    const slots = fillHours(
      [
        lesson('a', { isCancelled: true }),
        lesson('b', { startMinute: 535, endMinute: 590 }),
      ],
      hours,
      'room',
    );
    const row = { id: 'r', label: 'B204', slots };
    expect([0, 1, 2].map((hour) => isFreeAt(row, hour))).toEqual([
      true,
      false,
      true,
    ]);
    expect(showFree(row, 0).slots[0].courses).toEqual([]);
    expect(showFree(row, 1).slots[1].courses.length).toBe(1);
  });
});

describe('What differs from the usual week', () => {
  const textOf = (
    more: Partial<Lesson>,
    owner: 'pupil' | 'teacher' = 'pupil',
  ) => plainText(changeOf(lesson('a', more), owner)?.text);

  it('tells a lesson that is added, replaced or given by two people', () => {
    expect(textOf({ isExtra: true })).toBe('Cours ajouté');
    expect(textOf({ isCancelled: true, isReplaced: true })).toBe(
      'Annulé, autre cours à la place',
    );
    const gone = [{ id: 't2', firstName: 'Enzo', lastName: 'Rey' }];
    const teachers = [...lesson('a').teachers, ...gone];
    expect(textOf({ hasOtherTeachers: true, teachers })).toBe(
      'Avec un autre professeur',
    );
    expect(textOf({ hasOtherTeachers: true, replacedTeachers: gone })).toBe(
      'Remplacé par Hélène Faure',
    );
  });

  it('keeps the first change for the timetable, and all of them for the detail', () => {
    const planned = { date: '2027-03-09', startMinute: 600, endMinute: 655 };
    const several = lesson('a', {
      hasOtherTeachers: true,
      hasOtherRooms: true,
      roomType: null,
      planned,
    });
    const kinds = changesOf(several, 'pupil').map(({ kind }) => kind);
    expect(kinds).toEqual(['substitute', 'moved', 'room']);
    expect(changeOf(several, 'pupil')?.kind).toBe('substitute');
    const say = (isShort: boolean) =>
      changesOf(several, 'pupil').map((one) =>
        plainText(isShort ? one.short : one.text),
      );
    expect(say(true)).toEqual([
      'Remplacement',
      'Cours déplacé',
      'Salle changée',
    ]);
    expect(say(false)[1]).toBe('Cours déplacé, prévu de 10 h à 10 h 55');
    const cancelled = { ...several, isCancelled: true };
    expect(changesOf(cancelled, 'pupil').length).toBe(1);
    const at = { day: '2027-03-09', minute: 0 };
    const [{ changes }] = listChanges([several], 'pupil', at);
    expect(changes.map(({ text }) => plainText(text))).toEqual([
      'Remplacé par Hélène Faure',
      'Cours déplacé, prévu de 10 h à 10 h 55',
      'Salle changée : B204',
    ]);
  });

  it('tells other hours from another moment', () => {
    const planned = { date: '2027-03-09', startMinute: 480, endMinute: 535 };
    expect(textOf({ endMinute: 510, planned })).toBe(
      'Heures changées, prévu de 8 h à 8 h 55',
    );
    expect(textOf({ startMinute: 600, endMinute: 655, planned })).toBe(
      'Cours déplacé, prévu de 8 h à 8 h 55',
    );
  });
});
