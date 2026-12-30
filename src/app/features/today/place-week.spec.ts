import { Lesson, Schedule } from '../timetable/schedule';
import { DayLesson } from './day-texts';
import { ownersOf, Places, showPlaces } from './place-week';

const TUESDAY = '2027-03-09';
const slots = [2, 3].flatMap((weekday) =>
  [
    [480, 535],
    [535, 590],
    [605, 660],
  ].map(([startMinute, endMinute]) => ({
    weekday,
    startMinute,
    endMinute,
    hasBreakAfter: false,
    hasRecessAfter: false,
  })),
);
const lesson = (id: string, startMinute: number, more: object = {}) =>
  ({
    id,
    date: TUESDAY,
    startMinute,
    endMinute: startMinute + 55,
    isCancelled: false,
    isAway: false,
    subject: {
      id: 's',
      name: 'Anglais',
      shortName: 'ANG',
      colour: 2,
      isGeneric: false,
    },
    groups: [{ id: 'g1', kind: 'class', name: '2de B' }],
    teachers: [{ id: 't1', firstName: 'Hélène', lastName: 'Faure' }],
    replacedTeachers: [],
    rooms: [{ id: 'r1', name: 'B204' }],
    title: null,
    note: null,
    planned: null,
    ...more,
  }) as unknown as Lesson;
const place = (startMinute: number, more: object = {}) => ({
  day: '2027-03-10',
  startMinute,
  endMinute: startMinute + 110,
  isRoomFree: true,
  crossesRecess: false,
  ...more,
});
const own = lesson('own', 480) as DayLesson;

const show = (more: object = {}, lessons: Lesson[] = [], target = '') =>
  showPlaces({
    schedule: {
      slots,
      closures: [],
      weeks: [],
      lessons,
    } as unknown as Schedule,
    owner: { kind: 'group', id: 'g1', name: '2de B' },
    monday: '2027-03-08',
    lesson: own,
    found: { places: [], blocked: [], exchanges: [], ...more } as Places,
    target,
  });

describe('the week where a lesson looks for a place', () => {
  it('tells apart what is free, what asks something, and what cannot be', () => {
    const { places } = show({
      places: [place(480), place(535, { isRoomFree: false })],
      blocked: [{ ...place(605), clashes: ['teacher_away'] }],
    });
    expect(places.map((one) => [one.discouraged, one.conflict])).toEqual([
      [undefined, undefined],
      ['Autre salle à choisir.', undefined],
      [undefined, 'Professeur indisponible'],
    ]);
  });

  it('stops a long place where the next one starts, so that both can be pressed', () => {
    const { places } = show({ places: [place(480), place(535)] });
    expect(places[0].to).toBe(535 / 60);
    expect(places[1].to).toBe(645 / 60);
  });

  it('leaves out the cancelled lessons, whose time is free', () => {
    const { courses } = show({}, [lesson('a', 535, { isCancelled: true })]);
    expect(courses).toEqual([]);
  });

  it('marks the lessons to exchange with, even those of another class', () => {
    const [other, stranger] = [lesson('a', 535), lesson('b', 605)];
    const { courses } = show({ exchanges: [other, stranger] }, [
      own,
      other,
      lesson('c', 605),
    ]);
    expect(courses.map(({ id, aim }) => [id, aim?.state])).toEqual([
      ['own', undefined],
      ['a', 'free'],
      ['c', 'impossible'],
      ['b', 'free'],
    ]);
  });

  it('shows the lesson at the hour that is chosen', () => {
    const { held } = show({ places: [place(535)] }, [own], '2027-03-10 535');
    expect([held?.day, held?.from]).toEqual([1, 535 / 60]);
  });

  it('starts with the class, then its groups and its teachers', () => {
    const groups = [
      { id: 'g2', kind: 'group', name: 'LV2' },
      { id: 'g1', kind: 'class', name: '2de B' },
    ];
    const names = ownersOf({ ...own, groups } as DayLesson).map(
      ({ name }) => name,
    );
    expect(names).toEqual(['2de B', 'LV2', 'Hélène Faure']);
  });
});
