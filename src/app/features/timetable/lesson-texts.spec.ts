import {
  factsOf,
  FreeRoom,
  limitOf,
  missingSeats,
  OpenLesson,
  previewOf,
  sortRooms,
  statusesOf,
  titleOf,
} from './lesson-texts';
import { Lesson } from './schedule';

const lesson = (more: Partial<Lesson> = {}): Lesson => ({
  id: '1',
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
const room = (
  name: string,
  capacity: number | null,
  hasRightType = true,
): FreeRoom => ({ id: name, name, capacity, hasRightType });
const plain = (text: string | undefined) => text?.replaceAll('\u00a0', ' ');

describe('What a lesson says when it opens', () => {
  it('never tells a pupil about the class, nor how many they are', () => {
    const labels = factsOf(lesson(), 'pupil').map(({ label }) => label);
    expect(labels).toEqual(['Horaire', 'Salle', 'Professeur']);
    expect(factsOf(lesson(), 'group', 30).at(-1)).toEqual(
      jasmine.objectContaining({ label: 'Élèves', value: '30' }),
    );
  });

  it('says where the lesson was, with the day only when it changed', () => {
    const was = (date: string) =>
      plain(
        factsOf(
          lesson({ planned: { date, startMinute: 600, endMinute: 655 } }),
          'pupil',
        )[0]?.was,
      );
    expect(was('2027-03-09')).toBe('10 h à 10 h 55');
    expect(was('2027-03-08')).toBe('lundi 8 mars, 10 h à 10 h 55');
  });

  it('says so when nobody or no room is known', () => {
    const bare = lesson({ teachers: [], rooms: [] });
    const facts = factsOf(bare, 'pupil').map(({ value }) => value);
    expect(facts.slice(1)).toEqual(['Sans salle', 'À venir']);
    expect(previewOf(bare, 'pupil').lines?.map(({ text }) => text)).toContain(
      'Professeur à venir',
    );
  });

  it('names a change with words and not only a colour', () => {
    expect(statusesOf(lesson(), 'pupil')).toEqual([]);
    expect(statusesOf(lesson({ isCancelled: true }), 'pupil')[0]).toEqual(
      jasmine.objectContaining({ label: 'Annulé', tone: 'danger' }),
    );
  });

  it('never names a room that is still to confirm', () => {
    const pending = lesson({ rooms: [], isRoomPending: true });
    const found = factsOf(pending, 'pupil').find(
      ({ label }) => label === 'Salle',
    );
    expect(found?.value).toBe('Salle à confirmer');
  });

  it('says which type of room is still to choose, then where it is', () => {
    const roomOf = (more: Partial<Lesson>) =>
      factsOf(
        lesson({ roomType: 'Équipement sportif', rooms: [], ...more }),
        'pupil',
      ).find(({ label }) => label === 'Salle')?.value;
    expect(roomOf({})).toBe('Salle à choisir (Équipement sportif)');
    expect(roomOf({ rooms: [{ id: 'p', name: 'Piscine' }] })).toBe('Piscine');
    expect(roomOf({ isRoomPending: true })).toBe('Salle à confirmer');
  });

  it('gives a teacher the subject with the class', () => {
    expect(titleOf(lesson(), 'pupil')).toBe('Français');
    expect(titleOf(lesson(), 'teacher')).toBe('Français, 2de B');
  });
});

describe('What can still be done to a lesson', () => {
  const open = (
    actions: OpenLesson['actions'],
    more: Partial<OpenLesson['lesson']>,
  ): OpenLesson => ({
    lesson: {
      ...lesson(),
      version: 1,
      pupilCount: 30,
      hasBegun: false,
      isCalled: false,
      isOuting: false,
      keptRooms: [],
      ...more,
    },
    actions,
    shownAt: null,
  });

  it('says why something is missing, before anybody looks for it', () => {
    expect(limitOf(open(['rooms', 'move', 'cancel'], {}))).toBe('');
    expect(
      limitOf(open(['rooms'], { hasBegun: true, isCalled: true })),
    ).toContain('Vous pouvez seulement changer de salle');
    expect(limitOf(open([], { hasBegun: true }))).toContain(
      'Vous ne pouvez plus le changer',
    );
  });

  it('puts the rooms that are too small last, whatever their type', () => {
    const rooms = [
      room('small', 20),
      room('gym', 200, false),
      room('B205', 30),
      room('unknown', null),
    ];
    const sorted = sortRooms(rooms, 30).map((group) => [
      group.label,
      group.rooms.map(({ name }) => name),
    ]);
    expect(sorted).toEqual([
      ['Du bon type', ['B205', 'unknown']],
      ['D’un autre type', ['gym']],
      ['Trop petites', ['small']],
    ]);
  });

  it('counts the seats that are missing', () => {
    expect(plain(missingSeats(room('small', 20), 30))).toBe(
      'Il manque 10 places pour 30 élèves.',
    );
    expect(missingSeats(room('B205', 30), 30)).toBe('');
    expect(missingSeats(room('unknown', null), 30)).toBe('');
  });
});
