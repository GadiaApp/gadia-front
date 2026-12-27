import { SchoolWeek } from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';
import { formatShortDay, formatSpan } from '@shared/dates';

import { addDays } from '../timetable/schedule';

export type Week = Response<'school_hours.weeks'>['weeks'][number];

const MONTH = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const capitalised = (text: string) => text[0].toUpperCase() + text.slice(1);

const LETTERS = { a: 'A', b: 'B' } as const;

/**
 * Gives the proposed letter to the weeks that have none, in a school that uses them.
 */
export function fillLetters(weeks: Week[], proposal: Week[]): Week[] {
  if (!weeks.some(({ kind }) => kind)) return weeks;
  const proposed = new Map(proposal.map(({ monday, kind }) => [monday, kind]));
  return weeks.map((week) =>
    week.isOpen && !week.kind
      ? { ...week, kind: proposed.get(week.monday) ?? null }
      : week,
  );
}

/** The weeks as Aether shows them, next to the alternation that Gadia proposes */
export function showWeeks(weeks: Week[], proposal: Week[]): SchoolWeek[] {
  const proposed = new Map(proposal.map(({ monday, kind }) => [monday, kind]));
  return weeks.map(({ monday, kind, isOpen }) => {
    const friday = addDays(monday, 4);
    const [first, last] = [monday, friday].map(
      (day) => formatShortDay(day).split(' ')[0],
    );
    return {
      id: monday,
      month: capitalised(MONTH.format(new Date(monday))),
      short: `${first} au ${last}`,
      full: capitalised(formatSpan(monday, friday)),
      kind: isOpen && kind ? LETTERS[kind] : null,
      corrected: isOpen && kind !== proposed.get(monday),
    };
  });
}
