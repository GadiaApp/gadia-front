import {
  OverviewCourse,
  OverviewRow,
  OverviewSlot,
} from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';

import { BookedTime, bookedCourse, listBookedTimes } from './room-bookings';
import {
  headingOf,
  subjectOf,
  Lesson,
  longestDay,
  OwnerKind,
  Schedule,
  weekdayOf,
} from './schedule';

export type OverviewKind = Exclude<OwnerKind, 'pupil'>;
export type Choices = Response<'schedules.choices'>;
type Hour = Pick<Schedule['slots'][number], 'startMinute' | 'endMinute'>;

/** Hours of a day of the week, in their order. Those of the longest day when it has none. */
export function hoursOf(slots: Schedule['slots'], day: string): Hour[] {
  const own = slots
    .filter(({ weekday }) => weekday === weekdayOf(day))
    .sort((one, other) => one.startMinute - other.startMinute);
  return own.length ? own : longestDay(slots);
}

/**
 * First and last hour that a lesson covers, both included. One that fits none, because the hours
 * changed after it was published, goes to the nearest: it must not disappear.
 */
function placeOf({ startMinute, endMinute }: Hour, hours: Hour[]) {
  const covered = hours.flatMap((hour, index) =>
    hour.startMinute < endMinute && startMinute < hour.endMinute ? [index] : [],
  );
  if (covered.length) return [covered[0], covered.at(-1)!];
  const gaps = hours.map((hour) => Math.abs(hour.startMinute - startMinute));
  const nearest = gaps.indexOf(Math.min(...gaps));
  return [nearest, nearest];
}

const shortName = (one: { firstName: string; lastName: string }) =>
  `${one.firstName[0]}. ${one.lastName}`;

function showCourse(lesson: Lesson, kind: OverviewKind): OverviewCourse {
  const teachers = lesson.teachers.map(shortName).join(', ');
  const groups = lesson.groups.map(({ name }) => name).join(', ');
  const { subject } = headingOf(lesson, kind);
  const variants = {
    cancelled: lesson.isCancelled,
    substitute: lesson.hasOtherTeachers,
    moved: lesson.planned !== null,
  };
  const variant = (['cancelled', 'substitute', 'moved'] as const).find(
    (one) => variants[one],
  );
  return {
    id: lesson.id,
    subject: kind === 'room' ? groups || subjectOf(lesson) : subject,
    code: lesson.subject.shortName,
    color: lesson.subject.colour,
    room:
      kind === 'room'
        ? subjectOf(lesson)
        : lesson.rooms.map(({ name }) => name).join(', ') || undefined,
    teacher: kind === 'teacher' ? subjectOf(lesson) : teachers || undefined,
    variant,
  };
}

const meets = (one: Hour) => (other: Hour) =>
  one.startMinute < other.endMinute && other.startMinute < one.endMinute;

/**
 * Lessons that share a moment are in the same cell, which lasts as long as all of them. A booking
 * outside the hours of the school keeps none of them.
 */
export function fillHours(
  lessons: Lesson[],
  hours: Hour[],
  kind: OverviewKind,
  booked: BookedTime[] = [],
): OverviewSlot[] {
  if (!hours.length) return [];
  const taken = [
    ...lessons.map((one) => ({
      course: showCourse(one, kind),
      place: placeOf(one, hours),
    })),
    ...booked
      .filter((one) => hours.some(meets(one)))
      .map((one) => ({
        course: bookedCourse(one),
        place: placeOf(one, hours),
      })),
  ];
  const cells = taken
    .sort((one, other) => one.place[0] - other.place[0])
    .reduce<{ first: number; last: number; courses: OverviewCourse[] }[]>(
      (found, { course, place: [first, last] }) => {
        const before = found.at(-1);
        if (before && first <= before.last) {
          before.last = Math.max(before.last, last);
          before.courses.push(course);
        } else found.push({ first, last, courses: [course] });
        return found;
      },
      [],
    );
  const slots: OverviewSlot[] = [];
  let next = 0;
  for (const cell of cells) {
    while (next < cell.first) {
      slots.push({ courses: [] });
      next += 1;
    }
    slots.push({
      courses: cell.courses,
      columns: cell.last - cell.first + 1,
    });
    next = cell.last + 1;
  }
  while (next < hours.length) {
    slots.push({ courses: [] });
    next += 1;
  }
  return slots;
}

/** Whether nothing takes place at this hour: a cancelled lesson leaves its class free */
export function isFreeAt(row: OverviewRow, hour: number) {
  let next = 0;
  for (const { courses, columns = 1 } of row.slots) {
    next += columns;
    if (hour < next)
      return courses.every(({ variant }) => variant === 'cancelled');
  }
  return true;
}

/** Says "Libre" in place of a cancelled lesson, at the hour that is asked */
export function showFree(row: OverviewRow, hour: number): OverviewRow {
  let next = 0;
  const slots = row.slots.map((slot) => {
    const first = next;
    next += slot.columns ?? 1;
    const isAsked = first <= hour && hour < next;
    return isAsked && isFreeAt(row, hour) ? { ...slot, courses: [] } : slot;
  });
  return { ...row, slots };
}

/** Whose lesson it is. A group belongs to each class where it takes pupils. */
function ownersOf(
  lesson: Lesson,
  kind: OverviewKind,
  classesOf: Map<string, string[]>,
) {
  if (kind === 'teacher') return lesson.teachers.map(({ id }) => id);
  if (kind === 'room') return lesson.rooms.map(({ id }) => id);
  return [
    ...new Set(lesson.groups.flatMap(({ id }) => classesOf.get(id) ?? [])),
  ];
}

/** One line for each class, teacher or room, with the days one after the other */
export function listRows(
  schedule: Schedule,
  choices: Choices,
  kind: OverviewKind,
  days: string[],
): OverviewRow[] {
  const { slots, lessons } = schedule;
  const booked = kind === 'room' ? listBookedTimes(schedule, days) : [];
  const classesOf = new Map(
    choices.groups.map(({ id, classIds }) => [id, classIds]),
  );
  const found = new Map<string, Lesson[]>();
  for (const lesson of lessons)
    for (const id of ownersOf(lesson, kind, classesOf))
      found.set(id, [...(found.get(id) ?? []), lesson]);
  const owners = {
    group: choices.groups.filter((one) => one.kind === 'class'),
    room: choices.rooms,
    teacher: choices.teachers.map(({ id, firstName, lastName }) => ({
      id,
      name: `${firstName} ${lastName}`,
    })),
  }[kind];
  return owners.map(({ id, name }) => ({
    id,
    label: name,
    slots: days.flatMap((day) =>
      fillHours(
        (found.get(id) ?? []).filter(({ date }) => date === day),
        hoursOf(slots, day),
        kind,
        booked.filter(
          ({ date, booking }) => date === day && booking.room.id === id,
        ),
      ),
    ),
  }));
}
