import { ScheduleLesson } from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';
import { formatSpan } from '@shared/dates';

import {
  DAY_NAMES,
  Lesson,
  listBreaks,
  longestDay,
  OwnerKind,
  showLesson,
  toHours,
} from './schedule';

export type TypicalWeek = Response<'schedules.typical_pupil'>;

const LETTERS = { a: 'A', b: 'B' } as const;

/** A usual lesson, as one that nothing has changed */
const asLesson = (one: TypicalWeek['lessons'][number]): Lesson => ({
  ...one,
  date: '',
  isCancelled: false,
  hasOtherTeachers: false,
  hasOtherRooms: false,
  isRoomOpen: false,
  roomType: null,
  planned: null,
  replacedTeachers: [],
  isExtra: false,
  title: null,
  note: null,
  isReplaced: false,
  isAway: false,
});

/** The usual week, to print. Two lessons that take turns share their hour, each with its letter. */
export function showTypicalWeek(
  { slots, lessons, period }: TypicalWeek,
  owner: OwnerKind,
) {
  const weekdays = [
    ...new Set([...slots, ...lessons].map(({ weekday }) => weekday)),
  ].sort((one, other) => one - other);
  const hours = longestDay(slots).map(toHours);
  return {
    days: weekdays.map((weekday) => ({
      label: DAY_NAMES[weekday - 1],
      date: '',
    })),
    slots: hours,
    breaks: listBreaks(hours),
    closed: [],
    lessons: lessons.map((one): ScheduleLesson => ({
      ...showLesson(asLesson(one), owner, new Map()),
      day: weekdays.indexOf(one.weekday),
      week: one.week ? LETTERS[one.week] : undefined,
    })),
    title: `emploi du temps de l’année${period ? `, ${formatSpan(period.startsOn, period.endsOn)}` : ''}`,
  };
}
