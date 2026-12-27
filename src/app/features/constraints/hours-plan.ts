import { AvailabilityDay, Unavailability } from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';

import { DAY_NAMES, writeMinute } from '../timetable/schedule';

export type Rules = Response<'timetable_rules.show'>;
export type Slot = Response<'school_hours.slots'>['slots'][number];

/** Hours of a week when somebody, a class or a room is not available */
export type HoursRule = Pick<
  Rules['unavailabilities'][number],
  'weekday' | 'startMinute' | 'endMinute' | 'weeks' | 'isRequired'
>;

/**
 * The lessons of the week as a grid: a line for each hour when a lesson starts, on any day.
 */
export interface HoursGrid {
  weekdays: number[];
  starts: number[];
  days: AvailabilityDay[];
  hours: string[];
  slots: Slot[];
}

const LETTERS = { a: 'A', b: 'B' } as const;

const byHour = (one: HoursRule, other: HoursRule) =>
  one.weekday - other.weekday ||
  one.startMinute - other.startMinute ||
  one.endMinute - other.endMinute ||
  one.weeks.localeCompare(other.weeks);

export function gridOf(slots: Slot[]): HoursGrid {
  const inOrder = (values: number[]) =>
    [...new Set(values)].sort((one, other) => one - other);
  const weekdays = inOrder(slots.map(({ weekday }) => weekday));
  const starts = inOrder(slots.map(({ startMinute }) => startMinute));
  const isOpen = (weekday: number, start: number) =>
    slots.some((one) => one.weekday === weekday && one.startMinute === start);
  return {
    weekdays,
    starts,
    slots,
    hours: starts.map(writeMinute),
    days: weekdays.map((weekday) => ({
      label: DAY_NAMES[weekday - 1],
      slots: starts.length,
      closed: starts.flatMap((start, line) =>
        isOpen(weekday, start) ? [] : [line],
      ),
    })),
  };
}

const daySlots = ({ slots }: HoursGrid, weekday: number) =>
  slots
    .filter((one) => one.weekday === weekday)
    .sort((one, other) => one.startMinute - other.startMinute);

/** The lessons that a rule covers, or null when it starts or ends in the middle of one */
function coveredBy(rule: HoursRule, grid: HoursGrid) {
  const covered = daySlots(grid, rule.weekday).filter(
    ({ startMinute, endMinute }) =>
      startMinute < rule.endMinute && endMinute > rule.startMinute,
  );
  const isWhole =
    covered.at(0)?.startMinute === rule.startMinute &&
    covered.at(-1)?.endMinute === rule.endMinute;
  return isWhole ? covered : null;
}

const cellOf = (rule: HoursRule, slot: Slot, grid: HoursGrid) => ({
  day: grid.weekdays.indexOf(slot.weekday),
  slot: grid.starts.indexOf(slot.startMinute),
  degree: rule.isRequired ? ('required' as const) : ('wished' as const),
  ...(rule.weeks !== 'all' && { week: LETTERS[rule.weeks] }),
});

/**
 * "others" are the rules that the grid cannot show: outside the lessons, or on the same hour as
 * another one with a different degree. They must never be lost.
 */
export function toCells(rules: HoursRule[], grid: HoursGrid) {
  const cells = new Map<string, Unavailability>();
  const others: HoursRule[] = [];
  for (const rule of rules) {
    const covered = coveredBy(rule, grid);
    const added = (covered ?? []).map((slot) => cellOf(rule, slot, grid));
    const merged = added.map((cell) => {
      const former = cells.get(`${cell.day} ${cell.slot}`);
      if (!former) return cell;
      if (former.degree !== cell.degree) return null;
      const isSame = former.week === cell.week;
      return isSame ? former : { ...former, week: undefined };
    });
    if (!covered || merged.includes(null)) others.push(rule);
    else
      for (const cell of merged) cells.set(`${cell!.day} ${cell!.slot}`, cell!);
  }
  return { cells: [...cells.values()], others };
}

/** Lessons that follow each other and say the same become one rule */
export function fromCells(
  cells: Unavailability[],
  grid: HoursGrid,
): HoursRule[] {
  return grid.weekdays.flatMap((weekday, day) => {
    const rules: HoursRule[] = [];
    let isFollowed = false;
    for (const { startMinute, endMinute } of daySlots(grid, weekday)) {
      const line = grid.starts.indexOf(startMinute);
      const cell = cells.find((one) => one.day === day && one.slot === line);
      if (!cell) {
        isFollowed = false;
        continue;
      }
      const isRequired = cell.degree === 'required';
      const weeks = cell.week === 'A' ? 'a' : cell.week === 'B' ? 'b' : 'all';
      const last = rules.at(-1);
      if (
        isFollowed &&
        last?.isRequired === isRequired &&
        last.weeks === weeks
      ) {
        last.endMinute = endMinute;
      } else rules.push({ weekday, startMinute, endMinute, weeks, isRequired });
      isFollowed = true;
    }
    return rules;
  });
}

export const isSameRule = (one: HoursRule, other: HoursRule) =>
  byHour(one, other) === 0 && one.isRequired === other.isRequired;

export const inWeekOrder = (rules: HoursRule[]) => [...rules].sort(byHour);

export const withRule = (rules: HoursRule[], added: HoursRule) =>
  rules.some((one) => isSameRule(one, added))
    ? rules
    : inWeekOrder([...rules, added]);
