import type { Count } from '@gadia/aether-ui';

import { formatDay, formatPeriod, formatShortDay } from '@shared/dates';
import { counted } from '@shared/texts';

import type { History } from './absence-texts';

type MonthOfHalfDays = History['months'][number];
type HalfDay = History['halfDays'][number];

/** "mars", from "2027-03" */
export const monthName = (month: string) =>
  formatShortDay(`${month}-02`).split(' ')[1];

/** "2027-02", from "2027-03-14" */
export function monthBefore(day: string) {
  const [year, month] = day.split('-').map(Number);
  return month === 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, '0')}`;
}

/** "4 demi-journées sans motif valable en mars, et 1 en partie" */
export function thresholdText({
  month,
  unexcused: { whole, part },
}: Pick<MonthOfHalfDays, 'month' | 'unexcused'>) {
  const among = `sans motif valable en ${monthName(month)}`;
  if (whole === 0)
    return `${counted(part, 'demi-journée manquée', 'demi-journées manquées')} en partie ${among}`;
  const rest = part > 0 ? `, et ${part} en partie` : '';
  return `${counted(whole, 'demi-journée')} ${among}${rest}`;
}

/** "Le 9 mars 2027" when it lasts one day */
export const exemptionDays = ({
  startsOn,
  endsOn,
}: Pick<History['exemptions'][number], 'startsOn' | 'endsOn'>) =>
  startsOn === endsOn
    ? `Le ${formatDay(startsOn)}`
    : formatPeriod(startsOn, endsOn);

/** What the page of a pupil sums up. A half-day only missed in part never adds to the whole ones. */
export function countYear({
  absences,
  lates,
  halfDays,
}: Pick<History, 'absences' | 'lates' | 'halfDays'>): Count[] {
  const count = (keep: (half: HalfDay) => boolean) =>
    halfDays.filter(keep).length;
  const [real, whole, part, unexcused] = [
    absences.filter(({ isVoided }) => !isVoided).length,
    count(({ missed }) => missed === 'whole'),
    count(({ missed }) => missed === 'part'),
    count((half) => half.unexcused === 'whole'),
  ];
  const word = (total: number, one: string, many: string) =>
    total > 1 ? many : one;
  return [
    { count: real, label: word(real, 'Absence', 'Absences') },
    { count: lates.length, label: word(lates.length, 'Retard', 'Retards') },
    {
      count: whole,
      label: word(
        whole,
        'Demi-journée manquée en entier',
        'Demi-journées manquées en entier',
      ),
    },
    {
      count: part,
      label: word(
        part,
        'Demi-journée manquée en partie',
        'Demi-journées manquées en partie',
      ),
    },
    {
      count: unexcused,
      label: word(
        unexcused,
        'Demi-journée entière sans motif valable',
        'Demi-journées entières sans motif valable',
      ),
    },
  ];
}
