import {
  CourseMark,
  RankedPlace,
  TimetableClosure,
  TimetableCourse,
  TimetablePlace,
} from '@gadia/aether-ui/timetable';

import {
  byWorth,
  DraftBook,
  Exchange,
  Issue,
  keyOf,
  Lesson,
  Place,
  Slot,
  weekdayName,
  weekOf,
  WeekOwner,
  writePlace,
} from './draft-texts';

const weekText = (week: string | null) =>
  week ? `, semaine ${week.toUpperCase()}` : '';

/** "Jeudi 8 h 55, semaine A" */
export const describePlace = (place: Place) =>
  `${writePlace(place)}${weekText(place.week)}`;

/** A place where only the room is taken is not lost: another room can be chosen */
export const offerRooms = (book: DraftBook, places: Place[]) =>
  places.map((place) =>
    book.needsRoom(place) ? { ...place, state: 'discouraged' as const } : place,
  );

/** Days of the week when the school has hours, and the hours of the longest */
export function describeGrid(slots: Slot[]) {
  const weekdays = [...new Set(slots.map(({ weekday }) => weekday))].sort();
  const starts = slots.map(({ startMinute }) => startMinute);
  const ends = slots.map(({ endMinute }) => endMinute);
  const [start, end] = [Math.min(...starts), Math.max(...ends)];
  const slotsOf = (day: number) =>
    slots
      .filter(({ weekday }) => weekday === day)
      .sort((first, second) => first.startMinute - second.startMinute);
  const longest = weekdays
    .map(slotsOf)
    .sort((first, second) => second.length - first.length)
    .at(0);
  const closures: TimetableClosure[] = weekdays.flatMap((weekday, day) => {
    const last = slotsOf(weekday).at(-1)!.endMinute;
    return last < end - 60
      ? [{ day, from: last / 60, to: end / 60, label: 'Pas de cours' }]
      : [];
  });
  return {
    weekdays,
    days: weekdays.map((weekday) => ({
      label: weekdayName(weekday),
      date: '',
    })),
    periods: (longest ?? []).map(({ startMinute, endMinute }) => ({
      from: startMinute / 60,
      to: endMinute / 60,
    })),
    closures,
    startHour: start / 60,
    endHour: end / 60,
  };
}

/** Lessons that have a conflict: they stay marked as long as it exists */
export const lessonsInConflict = (issues: Issue[]) =>
  new Set(
    issues
      .filter(({ level }) => level === 'conflict')
      .flatMap(({ lessonIds }) => lessonIds),
  );

interface Shown {
  owner: WeekOwner;
  weekdays: number[];
  selectedIds: string[];
  inConflict: Set<string>;
  /** Null unless a lesson is being exchanged */
  exchanges: Map<string, Exchange> | null;
}

/** The lessons on the grid of a class, a teacher or a room */
export function listCourses(book: DraftBook, shown: Shown): TimetableCourse[] {
  const { owner, weekdays, selectedIds, inConflict, exchanges } = shown;
  const isLinked = (lesson: Lesson) => book.blockOf(lesson.id).length > 1;
  return [...book.lessons.values()].flatMap((lesson) => {
    const { weekday, startMinute, endMinute } = lesson;
    if (weekday === null || startMinute === null || endMinute === null)
      return [];
    if (!book.belongsTo(lesson, owner)) return [];
    const { subject } = book.courseOf(lesson);
    const marks: CourseMark[] = [
      ...(inConflict.has(lesson.id) ? ['conflict' as const] : []),
      ...(lesson.isLocked ? ['locked' as const] : []),
      ...(isLinked(lesson) ? ['linked' as const] : []),
    ];
    const exchange = exchanges?.get(lesson.id);
    const reasons =
      exchange && book.reasonsOf(exchange.issues, [lesson.id, ...selectedIds]);
    return [
      {
        id: lesson.id,
        day: weekdays.indexOf(weekday),
        from: startMinute / 60,
        to: endMinute / 60,
        subject: subject.name,
        code: subject.shortName,
        color: subject.colour,
        room: owner.kind === 'room' ? undefined : book.roomsText(lesson),
        teacher:
          owner.kind === 'class'
            ? book.teachersText(lesson)
            : book.groupsText(lesson),
        marks,
        week: weekOf(lesson),
        selected: selectedIds.includes(lesson.id),
        ...(exchange && {
          aim: {
            state: exchange.state,
            reason: reasons!.join(' ') || 'Les deux séances peuvent changer.',
          },
        }),
      },
    ];
  });
}

/** The school does not want a lesson to start here: the place would only hide the others */
const isForbiddenStart = ({ issues }: Place) =>
  issues.some(({ code }) => code === 'start');

/**
 * Where a lesson can go. A place is as high as one period, or stops at the next place of the same
 * period, so that those that follow stay separate, even for a lesson of two hours.
 */
export function listPlaces(
  book: DraftBook,
  places: Place[],
  weekdays: number[],
  slots: Slot[],
  ownIds: string[],
): TimetablePlace[] {
  const offered = places.filter((place) => !isForbiddenStart(place));
  return offered.map((place) => {
    const reasons = book.reasonsOf(place.issues, ownIds);
    const { weekday, startMinute } = place;
    const slot = slots.find(
      (one) =>
        one.weekday === weekday &&
        one.startMinute <= startMinute &&
        startMinute < one.endMinute,
    );
    const later = offered
      .filter((one) => one.weekday === weekday && one.startMinute > startMinute)
      .map((one) => one.startMinute);
    const end = Math.min(slot?.endMinute ?? place.endMinute, ...later);
    return {
      id: keyOf(place),
      day: weekdays.indexOf(place.weekday),
      from: place.startMinute / 60,
      to: end / 60,
      ...(place.week && { week: place.week === 'a' ? 'A' : 'B' }),
      ...(place.state === 'impossible' && { conflict: reasons[0] }),
      ...(place.state === 'discouraged' && { discouraged: reasons[0] }),
    };
  });
}

/** The same places in words, the best first */
export const rankPlaces = (
  book: DraftBook,
  places: Place[],
  ownIds: string[],
): RankedPlace[] =>
  [...places]
    .filter(({ state }) => state !== 'impossible')
    .sort(byWorth)
    .map((place) => ({
      id: keyOf(place),
      when: describePlace(place),
      state: place.state,
      reason:
        book.reasonsOf(place.issues, ownIds).join(' ') ||
        'Tout le monde est disponible.',
    }));

/** Lessons that can take the place of another, the best first */
export function rankExchanges(
  book: DraftBook,
  exchanges: Exchange[],
  lesson: Lesson,
): RankedPlace[] {
  const ranks = { free: 0, discouraged: 1, impossible: 2 };
  return exchanges
    .filter(({ state }) => state !== 'impossible')
    .sort(
      (first, second) =>
        ranks[first.state] - ranks[second.state] ||
        first.issues.length - second.issues.length,
    )
    .flatMap(({ lessonId, state, issues }) => {
      const other = book.lessons.get(lessonId);
      if (!other || other.weekday === null || other.startMinute === null)
        return [];
      const when = writePlace({
        weekday: other.weekday,
        startMinute: other.startMinute,
      });
      return [
        {
          id: lessonId,
          when: `${book.nameOf(other)}, ${when.toLowerCase()}`,
          state,
          reason:
            book.reasonsOf(issues, [lesson.id, lessonId]).join(' ') ||
            'Tout le monde est disponible.',
        },
      ];
    });
}

export interface WaitingSubject {
  id: string;
  name: string;
  minutes: number;
  total: number;
  lessons: Lesson[];
}

/** Lessons of a class, a teacher or a room that have no place yet, by subject */
export function listWaiting(
  book: DraftBook,
  owner: WeekOwner,
): WaitingSubject[] {
  const found = new Map<string, WaitingSubject>();
  for (const lesson of book.lessons.values()) {
    if (!book.belongsTo(lesson, owner)) continue;
    const { subject } = book.courseOf(lesson);
    const group = found.get(subject.id) ?? {
      id: subject.id,
      name: subject.name,
      minutes: 0,
      total: 0,
      lessons: [],
    };
    const share = lesson.weeks === 'all' ? 1 : 0.5;
    group.total += lesson.countedMinutes * share;
    if (lesson.weekday === null) {
      group.minutes += lesson.countedMinutes * share;
      group.lessons.push(lesson);
    }
    found.set(subject.id, group);
  }
  return [...found.values()]
    .filter(({ lessons }) => lessons.length)
    .sort((first, second) => first.name.localeCompare(second.name, 'fr'));
}
