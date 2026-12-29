import { OutlineDay } from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';

import { writeMinute } from '../timetable/schedule';

export type Slot = Response<'school_hours.slots'>['slots'][number];

/**
 * A line of a day: a lesson, a break or a meal, with its hours as "08:55". "inside" is "yes" when
 * another lesson can start during this one.
 */
export type DayRow = Record<'kind' | 'from' | 'to' | 'counted', string> & {
  inside?: string;
};

/** The lines of each day, from 1, a Monday, to 7 */
export type WeekPlan = ReadonlyMap<number, DayRow[]>;

export const KINDS = [
  { value: 'lesson', label: 'Cours' },
  { value: 'recess', label: 'Récréation' },
  { value: 'meal', label: 'Repas' },
];

const NOON = 12 * 60;

/** "08:55" */
export const writeTime = (minute: number) =>
  [Math.floor(minute / 60), minute % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');

/** Null while the hour is being typed */
export function readTime(text: string) {
  const [, hours, minutes] = /^(\d{2}):(\d{2})/.exec(text) ?? [];
  return hours ? Number(hours) * 60 + Number(minutes) : null;
}

const line = (kind: string, from: number, to: number, counted = 60) => ({
  kind,
  from: writeTime(from),
  to: writeTime(to),
  counted: String(counted),
});

/** What a school can start from, before it corrects it */
export const USUAL_DAY: DayRow[] = [
  line('lesson', 480, 535),
  line('lesson', 535, 590),
  line('recess', 590, 605),
  line('lesson', 605, 660),
  line('lesson', 660, 715),
  line('meal', 715, 780),
  line('lesson', 780, 835),
  line('lesson', 835, 890),
  line('recess', 890, 905),
  line('lesson', 905, 960),
  line('lesson', 960, 1015),
];

const isLesson = ({ kind }: DayRow) => kind === 'lesson';

/**
 * The lines of a day. The API only knows the lessons, and what follows each of them: a break, a
 * meal, or only the way from one room to another.
 */
export function rowsOf(slots: Slot[], weekday: number): DayRow[] {
  const day = slots
    .filter((slot) => slot.weekday === weekday)
    .sort((one, other) => one.startMinute - other.startMinute);
  return day.flatMap((slot, index) => {
    const { startMinute, endMinute, countedMinutes } = slot;
    const own = {
      ...line('lesson', startMinute, endMinute, countedMinutes),
      ...(slot.canStartInside && { inside: 'yes' }),
    };
    const next = day.at(index + 1);
    if (!next || !(slot.hasBreakAfter || slot.hasRecessAfter)) return [own];
    const kind = slot.hasBreakAfter ? 'meal' : 'recess';
    return [own, line(kind, endMinute, next.startMinute)];
  });
}

/** What the API keeps of the lines, once none of them is wrong */
export function slotsOf(plan: WeekPlan): Required<Slot>[] {
  return [...plan].flatMap(([weekday, rows]) =>
    rows.flatMap((row, index) => {
      if (!isLesson(row)) return [];
      const following = rows.slice(index + 1);
      const next = following.findIndex(isLesson);
      const pauses = following.slice(0, Math.max(next, 0));
      const has = (kind: string) => pauses.some((one) => one.kind === kind);
      return [
        {
          weekday,
          startMinute: readTime(row.from)!,
          endMinute: readTime(row.to)!,
          countedMinutes: Number(row.counted),
          hasBreakAfter: has('meal'),
          hasRecessAfter: has('recess') && !has('meal'),
          canStartInside: row.inside === 'yes',
        },
      ];
    }),
  );
}

/** The problem of each line, in the same order */
export function problemsOf(rows: DayRow[]) {
  return rows.map((row, index) => {
    const [from, to] = [readTime(row.from), readTime(row.to)];
    if (from === null || to === null) return 'Donnez le début et la fin.';
    if (to < from || (to === from && isLesson(row)))
      return 'La fin doit être après le début.';
    const before = rows
      .slice(0, index)
      .map((one) => readTime(one.to))
      .filter((end) => end !== null);
    if (from < Math.max(0, ...before))
      return 'Cette ligne commence avant la fin de la précédente.';
    const isBetween =
      rows.slice(0, index).some(isLesson) &&
      rows.slice(index + 1).some(isLesson);
    return isLesson(row) || isBetween
      ? undefined
      : 'Une pause se place entre deux cours.';
  });
}

const isAfternoonLesson = (row: DayRow) =>
  isLesson(row) && (readTime(row.from) ?? 0) >= NOON;

/** A day without any lesson is closed as a whole */
export const closesAfternoon = (rows: DayRow[]) =>
  rows.some(isLesson) && !rows.some(isAfternoonLesson);

/** Ends with the last lesson of the morning */
export function withoutAfternoon(rows: DayRow[]) {
  const first = rows.findIndex(isAfternoonLesson);
  const morning = first < 0 ? rows : rows.slice(0, first);
  const last = morning.filter(isLesson).at(-1);
  return last ? morning.slice(0, morning.indexOf(last) + 1) : [];
}

/** The morning of a day, then the afternoon of another one */
export const reopen = (rows: DayRow[], model: DayRow[]) => [
  ...rows,
  ...model.slice(withoutAfternoon(model).length),
];

/** The value that comes back the most */
export function commonest<Value>(values: Value[]): Value | undefined {
  const counts = new Map<Value, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort(([, one], [, other]) => other - one).at(0)?.[0];
}

export function outlineOf(label: string, rows: DayRow[]): OutlineDay {
  const blocks = rows.flatMap(({ kind, from, to }) => {
    const [start, end] = [readTime(from), readTime(to)];
    if (start === null || end === null || end <= start) return [];
    const rest = kind !== 'lesson';
    const name = KINDS.find(({ value }) => value === kind)!.label;
    const text = `${writeMinute(start)} à ${writeMinute(end)}`;
    return [{ from: start / 60, to: end / 60, text: rest ? name : text, rest }];
  });
  const lessons = blocks.filter(({ rest }) => !rest);
  const start = Math.min(...lessons.map(({ from }) => from));
  const end = Math.max(...lessons.map(({ to }) => to));
  const write = (hour: number) => writeMinute(Math.round(hour * 60));
  return {
    label,
    summary: lessons.length
      ? `${lessons.length} cours, de ${write(start)} à ${write(end)}`
      : 'Aucun cours',
    blocks,
    note: !rows.length
      ? 'Pas de cours'
      : closesAfternoon(rows)
        ? 'Après-midi fermé'
        : undefined,
    problem: problemsOf(rows).some(Boolean),
  };
}
