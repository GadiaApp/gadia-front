import { fillLetters, showWeeks } from './year-weeks';

const open = (monday: string, kind: 'a' | 'b' | null) => ({
  monday,
  kind,
  isOpen: true,
});

describe('The weeks of a year', () => {
  it('fills the missing letters, only in a school that uses them', () => {
    const proposal = [open('2027-09-27', 'a'), open('2027-10-04', 'b')];
    const without = [open('2027-09-27', null), open('2027-10-04', null)];
    const partly = [open('2027-09-27', 'b'), open('2027-10-04', null)];
    expect(fillLetters(without, proposal)).toEqual(without);
    expect(fillLetters(partly, proposal).map(({ kind }) => kind)).toEqual([
      'b',
      'b',
    ]);
  });

  it('names each week, and marks those that leave the alternation', () => {
    const weeks = [
      open('2027-09-27', 'a'),
      open('2027-10-04', 'a'),
      { monday: '2027-10-25', kind: null, isOpen: false },
    ];
    const proposal = [open('2027-09-27', 'a'), open('2027-10-04', 'b')];
    expect(showWeeks(weeks, proposal)).toEqual([
      {
        id: '2027-09-27',
        month: 'Septembre 2027',
        short: '27 au 1er',
        full: 'Du 27 septembre au 1er octobre',
        kind: 'A',
        corrected: false,
      },
      {
        id: '2027-10-04',
        month: 'Octobre 2027',
        short: '4 au 8',
        full: 'Du 4 au 8 octobre',
        kind: 'A',
        corrected: true,
      },
      {
        id: '2027-10-25',
        month: 'Octobre 2027',
        short: '25 au 29',
        full: 'Du 25 au 29 octobre',
        kind: null,
        corrected: false,
      },
    ]);
  });
});
