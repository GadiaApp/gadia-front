import { CourseMark } from '@gadia/aether-ui/timetable';

import { counted, listed } from '@shared/texts';

import { CalculationResult } from './calculation-texts';
import { Board } from './draft-texts';

type Found = CalculationResult['lessons'];

const NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export const writeNumber = (value: number) => NUMBER.format(value);

/** The draft as it would be with the timetable found */
export function boardWith(board: Board, found: Found): Board {
  const places = new Map(found.map((one) => [one.id, one]));
  return {
    ...board,
    lessons: board.lessons.map((lesson) => {
      const place = places.get(lesson.id);
      if (!place) return lesson;
      const { weekday, startMinute, endMinute, week, roomIds } = place;
      return {
        ...lesson,
        weekday,
        startMinute,
        endMinute,
        roomIds,
        placedWeek: lesson.weeks === 'either' ? week : lesson.placedWeek,
      };
    }),
  };
}

/** The lessons that somebody has to look at on the grid */
export function marksOf(board: Board, found: Found) {
  const places = new Map(found.map((one) => [one.id, one]));
  const marks = new Map<string, CourseMark>();
  for (const { id, weekday, startMinute } of board.lessons) {
    const place = places.get(id);
    if (!place || place.weekday === null) continue;
    if (weekday === null) marks.set(id, 'added');
    else if (place.weekday !== weekday || place.startMinute !== startMinute)
      marks.set(id, 'moving');
  }
  return marks;
}

/** "2 de moins": never better or worse, the school judges */
export function describeGap(before: number, after: number) {
  const text = writeNumber(Math.abs(after - before));
  if (text === '0') return 'Pareil';
  return `${text} de ${after < before ? 'moins' : 'plus'}`;
}

/** What somebody changed while the solver worked, or nothing */
export function describeChanges({
  addedCount,
  removedCount,
  changedCount,
  hasOtherChanges,
}: CalculationResult['changes']) {
  const lessons = [
    [addedCount, 'ajoutée'],
    [removedCount, 'retirée'],
    [changedCount, 'modifiée'],
  ] as const;
  const texts = lessons
    .filter(([count]) => count)
    .map(([count, what]) =>
      counted(count, `séance ${what}`, `séances ${what}s`),
    );
  return [
    texts.length ? `${listed(texts)}.` : '',
    hasOtherChanges
      ? 'Les horaires, les règles, les salles ou les inscriptions ont changé.'
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
