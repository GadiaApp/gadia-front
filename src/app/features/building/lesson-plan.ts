import { formatHours } from '@shared/texts';

import { DraftCourse, Lesson, LessonLink } from './draft-texts';

export interface NewLesson {
  count: number;
  slotCount: number;
  countedMinutes: number;
  weeks: Lesson['weeks'];
  roomTypeId?: string | null;
  needsRoom?: boolean;
  canCrossRecess?: boolean;
  isRoomPending?: boolean;
}

export const WEEKS = {
  all: 'Toutes',
  a: 'Semaine A',
  b: 'Semaine B',
  either: '1 sur 2, au choix',
} as const satisfies Record<Lesson['weeks'], string>;

export const LINKS = {
  together: {
    label: 'En même temps (barrette)',
    help: 'Elles se déplacent ensemble.',
  },
  follow: {
    label: 'À la suite',
    help: 'Sans pause entre elles, dans l’ordre choisi.',
  },
  no_follow: { label: 'Jamais à la suite', help: 'Autre chose entre elles.' },
  same_day: { label: 'Le même jour', help: 'À n’importe quelle heure.' },
  different_days: {
    label: 'Des jours différents',
    help: 'Pour répartir une matière dans la semaine.',
  },
  ordered: {
    label: 'Dans cet ordre',
    help: 'La première avant les autres dans la semaine.',
  },
} as const satisfies Record<
  LessonLink['kind'],
  { label: string; help: string }
>;

/** Minutes of a usual week: a lesson one week out of two counts for half */
export const sharedMinutes = (
  lessons: Pick<Lesson, 'countedMinutes' | 'weeks'>[],
) =>
  lessons.reduce(
    (sum, { countedMinutes, weeks }) =>
      sum + (weeks === 'all' ? countedMinutes : countedMinutes / 2),
    0,
  );

export type CourseState = 'teacher' | 'duration' | 'left' | 'over' | 'ready';

/** What a course still needs, the most important first */
export function stateOfCourse(
  { teachers, weeklyMinutes }: DraftCourse,
  lessons: Lesson[],
): CourseState {
  if (!teachers.length) return 'teacher';
  if (weeklyMinutes === null) return 'duration';
  const left = weeklyMinutes - sharedMinutes(lessons);
  if (left > 0) return 'left';
  return left < 0 ? 'over' : 'ready';
}

/**
 * Usual ways to share the hours of a week: only hours, one lesson of two hours, only lessons of two
 * hours, or of an hour and a half once the hours are cut. Nothing when they do not fall right.
 */
export function usualSplits(
  weeklyMinutes: number | null,
  hourMinutes: number,
  stepsPerHour = 1,
) {
  if (!weeklyMinutes) return [];
  const total = weeklyMinutes / hourMinutes;
  if (total > 10) return [];
  const lesson = (count: number, hours: number): NewLesson => ({
    count,
    slotCount: hours * stepsPerHour,
    countedMinutes: hours * hourMinutes,
    weeks: 'all',
  });
  const isWhole = Number.isInteger(total);
  const splits = [
    ...(isWhole ? [[lesson(total, 1)]] : []),
    ...(isWhole && total > 2 ? [[lesson(total - 2, 1), lesson(1, 2)]] : []),
    ...(total % 2 === 0 ? [[lesson(total / 2, 2)]] : []),
    ...(stepsPerHour > 1 ? listHalves(total, lesson) : []),
  ];
  return splits.map((lessons) => ({
    label: lessons
      .map(
        ({ count, countedMinutes }) =>
          `${count} × ${formatHours(countedMinutes)}`,
      )
      .join(' + '),
    lessons,
  }));
}

/** With lessons of an hour and a half: only them, or one of them and hours */
function listHalves(
  total: number,
  lesson: (count: number, hours: number) => NewLesson,
) {
  if (total % 1.5 === 0) return [[lesson(total / 1.5, 1.5)]];
  return total % 1 === 0.5 && total > 1.5
    ? [[lesson(total - 1.5, 1), lesson(1, 1.5)]]
    : [];
}

/** The same lessons, ready to be created for another course: what is alike is counted */
export function copyLessons(lessons: Lesson[]): NewLesson[] {
  const found = new Map<string, NewLesson>();
  for (const lesson of lessons) {
    const { slotCount, countedMinutes, weeks, roomTypeId } = lesson;
    const { needsRoom, canCrossRecess, isRoomPending } = lesson;
    const own = [slotCount, countedMinutes, weeks, roomTypeId];
    const key = [...own, needsRoom, canCrossRecess, isRoomPending].join(' ');
    const known = found.get(key);
    if (known) known.count += 1;
    else
      found.set(key, {
        count: 1,
        slotCount,
        countedMinutes,
        weeks,
        roomTypeId,
        needsRoom,
        canCrossRecess,
        isRoomPending,
      });
  }
  return [...found.values()];
}
