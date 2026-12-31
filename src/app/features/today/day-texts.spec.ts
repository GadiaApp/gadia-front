import {
  bylineOf,
  dayToSettle,
  decisionOf,
  DayLesson,
  findSettled,
  sortSubstitutes,
  spanOf,
  tooLate,
  urgencyOf,
} from './day-texts';
import { writeMoment } from '../timetable/schedule';

const lesson = (more: Partial<DayLesson> = {}): DayLesson => ({
  id: '1',
  date: '2027-03-09',
  startMinute: 600,
  endMinute: 655,
  isCancelled: false,
  hasOtherTeachers: false,
  hasOtherRooms: false,
  isRoomOpen: false,
  roomType: null,
  planned: null,
  subject: {
    id: 's',
    name: 'Anglais',
    shortName: 'ANG',
    colour: 2,
    isGeneric: false,
  },
  groups: [{ id: 'g', kind: 'class', name: '2de B' }],
  teachers: [{ id: 't', firstName: 'Hélène', lastName: 'Faure' }],
  replacedTeachers: [],
  rooms: [{ id: 'r', name: 'B204' }],
  isRoomPending: false,
  isExtra: false,
  title: null,
  note: null,
  isReplaced: false,
  isAway: false,
  version: 1,
  pupilCount: 30,
  hasBegun: false,
  absentTeacherIds: [],
  closedRoomIds: [],
  isOuting: false,
  changedBy: null,
  changedAt: null,
  shownAt: null,
  ...more,
});
const plain = (text: string | undefined) => text?.replaceAll('\u00a0', ' ');

describe('A day to settle', () => {
  it('opens on the next working day in the evening and at the weekend', () => {
    const at = (day: string, minute: number) => dayToSettle({ day, minute });
    expect(at('2027-03-09', 460)).toBe('2027-03-09');
    expect(at('2027-03-09', 1100)).toBe('2027-03-10');
    expect(at('2027-03-12', 1240)).toBe('2027-03-15');
    expect(at('2027-03-13', 600)).toBe('2027-03-15');
  });

  it('says how soon a lesson starts, only in the hour before', () => {
    const at = (minute: number, day = '2027-03-09') =>
      urgencyOf(lesson(), { day, minute });
    expect(at(580)).toBe('Dans 20 minutes');
    expect(at(599)).toBe('Dans 1 minute');
    expect(at(500)).toBeUndefined();
    expect(at(610)).toBe('Déjà commencé');
    expect(at(580, '2027-03-08')).toBeUndefined();
  });

  it('says what was decided', () => {
    const say = (more: Partial<DayLesson>) =>
      plain(decisionOf(lesson(more), '2027-03-09'));
    expect(say({ isCancelled: true })).toBe('annulé');
    expect(say({ isCancelled: true, isOuting: true })).toBe(
      'annulé, classe en sortie',
    );
    expect(say({ hasOtherTeachers: true })).toBe('remplacé par Hélène Faure');
    expect(say({ hasOtherTeachers: true, teachers: [] })).toBe(
      'sans professeur',
    );
    const planned = { date: '2027-03-09', startMinute: 480, endMinute: 535 };
    expect(say({ planned })).toBe('cours déplacé, prévu de 8 h à 8 h 55');
    expect(say({ planned, date: '2027-03-11' })).toBe(
      'déplacé au jeudi 11 mars, à 10 h',
    );
    expect(say({ hasOtherRooms: true })).toBe('salle B204');
    expect(say({ hasOtherTeachers: true, planned, hasOtherRooms: true })).toBe(
      'remplacé par Hélène Faure ; cours déplacé, prévu de 8 h à 8 h 55 ; salle B204',
    );
  });

  it('says who did it, and when families will see it', () => {
    const changedBy = { id: 'k', firstName: 'Karim', lastName: 'Picard' };
    const changedAt = new Date(2027, 2, 9, 7, 38).toISOString();
    const shownAt = new Date(2027, 2, 10, 7).toISOString();
    const now = { day: '2027-03-09', minute: 460 };
    const say = (more: Partial<DayLesson>) =>
      plain(bylineOf(lesson({ changedBy, changedAt, ...more }), now));
    expect(say({})).toBe('Fait par Karim Picard à 7 h 38');
    expect(say({ shownAt })).toBe(
      'Fait par Karim Picard à 7 h 38. Les familles le verront demain à 7 h.',
    );
    expect(say({ changedBy: null, changedAt: null })).toBe('');
  });

  it('writes a moment to come', () => {
    const now = { day: '2027-03-12', minute: 1240 };
    const write = (day: number, hour: number) =>
      plain(writeMoment(new Date(2027, 2, day, hour).toISOString(), now));
    expect(write(12, 22)).toBe('à 22 h');
    expect(write(13, 7)).toBe('demain à 7 h');
    expect(write(15, 7)).toBe('lundi à 7 h');
  });

  it('knows when families would see a change after the lesson', () => {
    const shownAt = (hour: number) => new Date(2027, 2, 9, hour).toISOString();
    expect(tooLate(lesson(), shownAt(7))).toBeFalse();
    expect(tooLate(lesson(), shownAt(11))).toBeTrue();
    expect(tooLate(lesson(), null)).toBeFalse();
  });

  it('tells what a colleague has just settled', () => {
    const changedBy = { id: 'k', firstName: 'Karim', lastName: 'Picard' };
    const settled = [lesson({ changedBy, isCancelled: true })];
    expect(findSettled([lesson()], settled)?.id).toBe('1');
    expect(findSettled([], settled)).toBeUndefined();
  });

  it('shares out the free teachers without choosing one', () => {
    const teacher = (
      id: string,
      subjects: string[],
      teachesSubject: boolean,
    ) => ({
      id,
      firstName: id,
      lastName: 'X',
      subjectsWithPupils: subjects,
      teachesSubject,
      dayMinutes: 180,
    });
    const groups = sortSubstitutes(
      [
        teacher('a', ['Français'], true),
        teacher('b', [], true),
        teacher('c', [], false),
      ],
      lesson(),
    );
    const said = groups.map(({ label, options }) => [
      label,
      options.map(({ value, hint, aside }) => [value, hint, plain(aside)]),
    ]);
    expect(said).toEqual([
      [
        'Professeurs de la classe, libres',
        [['a', 'Enseigne à ces élèves : Français', '3 h de cours']],
      ],
      [
        'Professeurs de la matière, libres',
        [['b', 'Enseigne la matière : Anglais', '3 h de cours']],
      ],
      ['Autres professeurs libres', [['c', undefined, '3 h de cours']]],
    ]);
  });

  it('reads the two ends of a period', () => {
    expect(spanOf('2027-03-09T08:00', '2027-03-10T17:30')).toEqual({
      startsOn: '2027-03-09',
      startMinute: 480,
      endsOn: '2027-03-10',
      endMinute: 1050,
    });
    expect(spanOf('2027-03-09T08:00', '2027-03-09T08:00')).toBeNull();
    expect(spanOf('', '2027-03-09T08:00')).toBeNull();
  });
});
