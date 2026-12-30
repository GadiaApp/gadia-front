import { TimetableCourse, TimetablePlace } from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';
import { formatShortDay } from '@shared/dates';

import {
  closedTimes,
  dayName,
  daysOf,
  fullDay,
  headingOf,
  Lesson,
  longestDay,
  OwnerKind,
  Schedule,
  writeMinute,
} from '../timetable/schedule';
import { DayLesson } from './day-texts';

export type Places = Response<'days.places'>;
type Blocked = Places['blocked'][number];

/** Whose week is shown while a lesson looks for another place */
export interface WeekOwner {
  kind: Extract<OwnerKind, 'group' | 'teacher'>;
  id: string;
  name: string;
}

export const keyOf = (one: { day: string; startMinute: number }) =>
  `${one.day} ${one.startMinute}`;

/** Short: they are read inside an hour of the week */
const REASONS: Record<Blocked['clashes'][number], string> = {
  teacher_away: 'Professeur indisponible',
  teacher_busy: 'Professeur déjà pris',
  pupils_away: 'Classe indisponible',
  pupils_busy: 'Classe déjà prise',
  room_busy: 'Salle déjà prise',
};

/** The class first, then the other groups and the teachers of the lesson */
export function ownersOf({ groups, teachers }: DayLesson): WeekOwner[] {
  const isGroup = ({ kind }: DayLesson['groups'][number]) => kind === 'group';
  return [
    ...[...groups]
      .sort((one, other) => Number(isGroup(one)) - Number(isGroup(other)))
      .map(({ id, name }) => ({ kind: 'group' as const, id, name })),
    ...teachers.map(({ id, firstName, lastName }) => ({
      kind: 'teacher' as const,
      id,
      name: `${firstName} ${lastName}`,
    })),
  ];
}

interface Shown {
  schedule: Schedule;
  owner: WeekOwner;
  monday: string;
  lesson: DayLesson;
  found: Places;
  /** A free hour, another lesson, or nothing yet */
  target: string;
}

const toHours = (one: { startMinute: number; endMinute: number }) => ({
  from: one.startMinute / 60,
  to: one.endMinute / 60,
});

/**
 * The week where a lesson looks for another place: the free hours, those that cannot be, with the
 * reason, and the lessons that it can exchange its time with.
 */
export function showPlaces(shown: Shown) {
  const { schedule, owner, monday, lesson, found, target } = shown;
  const dates = daysOf(schedule, monday);
  const periods = longestDay(schedule.slots).map(toHours);
  const exchanges = new Set(found.exchanges.map(({ id }) => id));
  const isHeld = (one: Lesson) => !one.isCancelled && !one.isAway;
  const lessons = schedule.lessons.filter(
    (one) => dates.includes(one.date) && isHeld(one),
  );
  const known = new Set(lessons.map(({ id }) => id));
  const others = found.exchanges.filter(
    (one) => dates.includes(one.date) && !known.has(one.id),
  );
  const describe = (one: Lesson): TimetableCourse => {
    const { subject, detail } = headingOf(one, owner.kind);
    return {
      id: one.id,
      day: dates.indexOf(one.date),
      ...toHours(one),
      subject,
      code: owner.kind === 'teacher' ? undefined : one.subject.shortName,
      color: one.subject.colour,
      room: one.rooms.map(({ name }) => name).join(', ') || undefined,
      teacher: detail,
      selected: one.id === lesson.id || one.id === target,
      ...(one.id !== lesson.id && {
        aim: exchanges.has(one.id)
          ? { state: 'free' as const, reason: 'Échange possible.' }
          : { state: 'impossible' as const, reason: 'Échange impossible.' },
      }),
    };
  };
  const courses = [...lessons, ...others].map(describe);
  const chosen = found.places.find((one) => keyOf(one) === target);
  const held =
    chosen && dates.includes(chosen.day)
      ? {
          ...describe(lesson),
          day: dates.indexOf(chosen.day),
          ...toHours(chosen),
        }
      : undefined;
  const hours = [...periods, ...courses];
  return {
    days: dates.map((date) => ({
      label: dayName(date),
      date: formatShortDay(date),
    })),
    periods,
    closures: closedTimes(schedule, dates),
    startHour: Math.min(8, ...hours.map(({ from }) => from)),
    endHour: Math.max(...hours.map(({ to }) => to), 9),
    courses,
    held,
    places: listPlaces(found, dates),
  };
}

/** A place stops where the next one of its day starts, so that each can be pressed */
function listPlaces(
  { places, blocked }: Places,
  dates: string[],
): TimetablePlace[] {
  const all = [
    ...places.map((one) => ({
      ...one,
      discouraged: [
        one.isRoomFree ? '' : 'Autre salle à choisir.',
        one.crossesRecess ? 'Traverse la récréation.' : '',
      ]
        .filter(Boolean)
        .join(' '),
      conflict: '',
    })),
    ...blocked.map((one) => ({
      ...one,
      discouraged: '',
      conflict: one.clashes.map((clash) => REASONS[clash]).join(', '),
    })),
  ].filter(({ day }) => dates.includes(day));
  return all.map(({ day, startMinute, endMinute, discouraged, conflict }) => {
    const later = all
      .filter((one) => one.day === day && one.startMinute > startMinute)
      .map((one) => one.startMinute);
    return {
      id: keyOf({ day, startMinute }),
      day: dates.indexOf(day),
      ...toHours({ startMinute, endMinute: Math.min(endMinute, ...later) }),
      ...(discouraged && { discouraged }),
      ...(conflict && { conflict }),
    };
  });
}

/** "Mardi 9 mars, 8 h" */
export const writeWhen = (day: string, startMinute: number) =>
  `${fullDay(day)}, ${writeMinute(startMinute)}`;
