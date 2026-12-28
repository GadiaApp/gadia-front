import { formatDay } from '@shared/dates';

import type { History } from './absence-texts';
import {
  countYear,
  exemptionDays,
  monthBefore,
  monthName,
  thresholdText,
} from './half-day-texts';

const month = (whole: number, part: number) => ({
  month: '2027-03',
  unexcused: { whole, part },
});

describe('Texts of the half-days', () => {
  it('name a month, and find the one before', () => {
    expect(monthName('2027-03')).toBe('mars');
    expect(monthBefore('2027-03-14')).toBe('2027-02');
    expect(monthBefore('2027-01-31')).toBe('2026-12');
  });

  it('say what has reached a threshold', () => {
    expect(thresholdText(month(4, 0))).toMatch(
      /^4 demi-journées sans motif valable en mars$/,
    );
    expect(thresholdText(month(4, 1))).toMatch(/en mars, et 1 en partie$/);
    expect(thresholdText(month(0, 4))).toMatch(
      /^4 demi-journées manquées en partie sans motif valable en mars$/,
    );
  });

  it('give the days of an exemption, or its only day', () => {
    const [startsOn, endsOn] = ['2027-03-01', '2027-03-26'];
    expect(exemptionDays({ startsOn, endsOn })).toMatch(/^Du 1er mars/);
    expect(exemptionDays({ startsOn, endsOn: startsOn })).toBe(
      `Le ${formatDay(startsOn)}`,
    );
  });

  it('count a year without the absences that were voided', () => {
    const half = { date: '2027-03-01', part: 'morning', isToCheck: false };
    const history = {
      absences: [{ isVoided: false }, { isVoided: true }],
      lates: [],
      halfDays: [
        { ...half, missed: 'whole', unexcused: 'whole' },
        { ...half, missed: 'whole', unexcused: null },
        { ...half, missed: 'part', unexcused: 'part' },
      ],
    } as unknown as History;
    expect(countYear(history)[0].label).toBe('Absence');
    expect(countYear(history).map(({ count }) => count)).toEqual([
      1, 0, 2, 1, 1,
    ]);
  });
});
