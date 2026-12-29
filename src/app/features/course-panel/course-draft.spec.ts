import { gapOfShares, Member, writeTeam } from './course-draft';

const member = (more: Partial<Member> = {}): Member => ({
  id: undefined,
  person: { id: 't1', firstName: 'Hélène', lastName: 'Faure' },
  isWhole: true,
  isOver: false,
  isNew: false,
  origin: null,
  startsOn: '2026-09-01',
  endsOn: '',
  hours: '',
  ...more,
});
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

describe('Teachers who share the hours of a course', () => {
  it('are told what is left, or given twice', () => {
    const gap = (...hours: string[]) =>
      plain(
        gapOfShares(
          hours.map((one) => member({ hours: one })),
          240,
        ),
      );
    expect(gap('2,5', '1,5')).toBe('');
    expect(gap('2', '1')).toBe('Il reste 1 h sans professeur.');
    expect(gap('3', '2')).toBe('Les parts dépassent la durée de 1 h.');
  });

  it('are told nothing while a part is empty', () => {
    expect(gapOfShares([member({ hours: '1' }), member()], 240)).toBe('');
  });

  it('do not count a substitute nor somebody who left', () => {
    const team = [
      member({ hours: '4' }),
      member({ hours: '2', isWhole: false }),
      member({ hours: '2', isOver: true }),
    ];
    expect(gapOfShares(team, 240)).toBe('');
  });

  it('send their part in minutes, and nothing for an equal one', () => {
    const sent = writeTeam([member({ hours: '1,5' }), member()]);
    expect(sent.map(({ weeklyMinutes }) => weeklyMinutes)).toEqual([90, null]);
  });
});
