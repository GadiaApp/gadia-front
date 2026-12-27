import { DayRepairMove, describeRepairMove, titleRepair } from './repair-texts';

const move = (more: object = {}) =>
  ({
    day: '2027-03-11',
    startMinute: 600,
    endMinute: 655,
    roomIds: ['b'],
    version: 1,
    lesson: {
      id: 'l',
      date: '2027-03-09',
      startMinute: 480,
      subject: { name: 'Anglais' },
      groups: [{ name: '2de B' }],
      rooms: [{ id: 'a', name: 'A112' }],
    },
    ...more,
  }) as unknown as DayRepairMove;
const rooms = new Map([['b', 'B204']]);

describe('A proposal to repair a day', () => {
  it('says where each lesson goes, with its other room', () => {
    expect(describeRepairMove(move(), rooms)).toEqual({
      id: 'l',
      name: 'Anglais, 2de B',
      before: 'Mardi 9 mars, 8\u00a0h',
      after: 'Jeudi 11 mars, 10\u00a0h, salle B204',
    });
  });

  it('says nothing of a room that does not change', () => {
    const same = move({ roomIds: ['a'] });
    expect(describeRepairMove(same, rooms).after).toBe(
      'Jeudi 11 mars, 10\u00a0h',
    );
  });

  it('separates the lessons asked for from the others that move', () => {
    const others = [move(), move({ lesson: { ...move().lesson, id: 'm' } })];
    expect(titleRepair(others, ['l'])).toBe(
      '1 cours trouve une autre heure, 1 autre cours bouge',
    );
    expect(titleRepair([move()], ['l'])).toBe(
      '1 cours trouve une autre heure, aucun autre cours ne bouge',
    );
  });
});
