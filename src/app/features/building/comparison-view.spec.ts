import { CalculationResult } from './calculation-texts';
import {
  boardWith,
  describeChanges,
  describeGap,
  marksOf,
} from './comparison-view';
import { Board } from './draft-texts';

const place = (weekday: number | null, startMinute: number | null) => ({
  weekday,
  startMinute,
  endMinute: startMinute && startMinute + 55,
  roomIds: [],
});
const board = {
  lessons: [
    { id: 'same', placedWeek: null, ...place(1, 480) },
    { id: 'moved', placedWeek: null, ...place(1, 540) },
    { id: 'new', placedWeek: null, ...place(null, null) },
    { id: 'lost', placedWeek: null, ...place(3, 480) },
  ],
} as unknown as Board;
const found = [
  { id: 'same', week: null, ...place(1, 480) },
  { id: 'moved', week: null, ...place(2, 540) },
  { id: 'new', week: null, ...place(4, 600) },
  { id: 'lost', week: null, ...place(null, null) },
] as CalculationResult['lessons'];

describe('The comparison with the timetable found', () => {
  it('gives the lessons their new place and changes nothing else', () => {
    const after = boardWith(board, found);
    expect(after.lessons.map(({ weekday }) => weekday)).toEqual([
      1,
      2,
      4,
      null,
    ]);
    expect(board.lessons[1].weekday).toBe(1);
  });

  it('marks what moves and what is new', () => {
    const marks = marksOf(board, found);
    expect(marks.get('same')).toBeUndefined();
    expect(marks.get('moved')).toBe('moving');
    expect(marks.get('new')).toBe('added');
  });

  it('writes a difference in words', () => {
    expect(describeGap(5, 3)).toBe('2 de moins');
    expect(describeGap(1.2, 1.5)).toBe('0,3 de plus');
    expect(describeGap(2, 2)).toBe('Pareil');
  });

  it('says what has changed since the calculation started', () => {
    const none = {
      addedCount: 0,
      removedCount: 0,
      changedCount: 0,
      hasOtherChanges: false,
    };
    expect(describeChanges(none)).toBe('');
    expect(describeChanges({ ...none, addedCount: 2, changedCount: 1 })).toBe(
      '2 séances ajoutées et 1 séance modifiée.',
    );
    expect(describeChanges({ ...none, hasOtherChanges: true })).toBe(
      'Les horaires, les règles, les salles ou les inscriptions ont changé.',
    );
  });
});
