import { SUBJECT_COLOR_NAMES } from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { counted, plain } from '@shared/texts';

export type Subject = Response<'subjects.index'>[number];
export type SubjectTeacher = Response<'subject_teachers.index'>[number];

export const colourName = (colour: number) =>
  SUBJECT_COLOR_NAMES.at(colour - 1) ?? '';

/**
 * The colour that the fewest subjects have, to tell a new one apart. Those that nobody teaches are
 * rarely next to it.
 */
export function freeColour(subjects: Subject[]) {
  const uses = SUBJECT_COLOR_NAMES.map(
    (_, index) =>
      subjects.filter(
        ({ colour, isGeneric }) => !isGeneric && colour === index + 1,
      ).length,
  );
  return uses.indexOf(Math.min(...uses)) + 1;
}

/** Finds the other subject that already has this name */
export const findTwin = (subjects: Subject[], name: string, id?: string) =>
  subjects.find(
    (one) => one.id !== id && plain(one.name.trim()) === plain(name.trim()),
  );

/** "Claire Martin", "Claire Martin, Enzo Rey", then "Claire Martin et 2 autres" */
export const shorten = (names: string[]) =>
  names.length > 2
    ? `${names[0]} et ${counted(names.length - 1, 'autre')}`
    : names.join(', ');
