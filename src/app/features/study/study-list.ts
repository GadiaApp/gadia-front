import type { Response } from '@core/api-client';

export type StudyCall = Response<'study.show'>;
export type StudyPupil = StudyCall['pupils'][number];
export type Place = StudyCall['place'];
export type Found = Response<'study.gate'>['pupils'][number];

export const PLACES: Record<Place, string> = {
  study: 'Permanence',
  library: 'CDI',
};

const OTHER_PLACES: Record<Place, string> = {
  study: 'Au CDI',
  library: 'En permanence',
};

export type Mark = 'present' | 'absent';

/** By pupil: null for somebody who is not in this list, because they are in the other place */
export type Marks = ReadonlyMap<string, Mark | null>;

/**
 * Everybody is there to begin with, like in a lesson, but for who was announced away or seen in the
 * other place
 */
export const startMarks = ({ pupils }: StudyCall): Marks =>
  new Map(
    pupils
      .filter(({ isRelative }) => !isRelative)
      .map(({ pupil, isPresent, isElsewhere, isAnnounced }) => {
        if (isPresent !== null)
          return [pupil.id, isPresent ? 'present' : 'absent'];
        if (isElsewhere) return [pupil.id, null];
        return [pupil.id, isAnnounced ? 'absent' : 'present'];
      }),
  );

const idsOf = (marks: Marks, wanted: Mark) =>
  [...marks].filter(([, mark]) => mark === wanted).map(([id]) => id);

/** What is sent to the API */
export const listOf = (marks: Marks, version: number) => ({
  version,
  present: idsOf(marks, 'present'),
  absent: idsOf(marks, 'absent'),
});

/** What to know of a pupil before calling them. The reason of an absence is never said. */
export function hintOf(
  { isElsewhere, isAnnounced, isAway, isExpected }: StudyPupil,
  place: Place,
) {
  if (isElsewhere) return OTHER_PLACES[place];
  if (isAnnounced) return 'Absence annoncée';
  if (isAway) return 'Manquait au cours d’avant';
  return isExpected || place === 'library' ? undefined : 'Pas attendu ici';
}

const isToCheck = (one: StudyPupil) =>
  one.isAnnounced || one.isAway || one.isElsewhere;

/** Those to look at first, then the others, both by name */
export const arrange = (pupils: StudyPupil[]) => [
  ...pupils.filter(isToCheck),
  ...pupils.filter((one) => !isToCheck(one)),
];

/** Somebody found by their name, whom nobody waited for */
export const addedPupil = ({ pupil }: Found): StudyPupil => ({
  pupil,
  isPresent: null,
  isExpected: false,
  isAnnounced: false,
  isElsewhere: false,
  isAway: false,
  isRelative: false,
});
