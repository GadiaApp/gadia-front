import { Response } from '@core/api-client';
import { canHaveSpecialities } from '@shared/level-grades';
import { plain } from '@shared/texts';

export type Training = Response<'trainings.index'>[number];
export type Level = Response<'levels.index'>[number];

/** The technological series, as the ministry lists them */
const SERIES = [
  'STMG',
  'STI2D',
  'STL',
  'ST2S',
  'STD2A',
  'STHR',
  'S2TMD',
  'STAV',
];

const GENERAL = 'Générale';

const GRADES: [RegExp, string, string][] = [
  [/^(seconde|2n?de?)\b/, '2DE', '2'],
  [/^(premiere|1(e|re|ere))\b/, '1RE', '1'],
  [/^(terminale|term|tle)\b/, 'TLE', 'T'],
  [/^(sixieme|6e?(me)?)\b/, '6E', '6'],
  [/^(cinquieme|5e?(me)?)\b/, '5E', '5'],
  [/^(quatrieme|4e?(me)?)\b/, '4E', '4'],
  [/^(troisieme|3e?(me)?)\b/, '3E', '3'],
];

const gradeOf = (name: string) =>
  GRADES.find(([words]) => words.test(plain(name).trim()));

/** "1RE" for "Première", and nothing for a name that says more, such as "Première pro" */
export const suggestShortName = (name: string) =>
  /^\S+$/.test(name.trim()) ? (gradeOf(name)?.[1] ?? '') : '';

export const trainingsOf = (trainings: Training[], levelId: string) =>
  trainings.filter((one) => one.levelId === levelId);

/** What a level can still have: the general training, then the series */
export const suggestTrainings = (level: Level, known: Training[]) =>
  canHaveSpecialities(level)
    ? [GENERAL, ...SERIES].filter(
        (name) => !known.some((one) => plain(one.name) === plain(name)),
      )
    : [];

/** A training to create, tied to the one of the same name in the level above */
export function describeNew(
  name: string,
  level: Level,
  levels: Level[],
  trainings: Training[],
) {
  const above = levels[levels.findIndex(({ id }) => id === level.id) + 1];
  const same = trainings.find(
    (one) => one.levelId === above?.id && plain(one.name) === plain(name),
  );
  const isGeneral = name === GENERAL;
  const start = gradeOf(level.name)?.[2] ?? '';
  return {
    name,
    shortName: isGeneral || !start ? null : `${start}${name}`,
    hasElectives: isGeneral,
    nextId: same?.id ?? null,
  };
}

/** The one of the same name in the level below, when nothing follows it yet */
export function findBelow(
  name: string,
  level: Level,
  levels: Level[],
  trainings: Training[],
) {
  const below = levels[levels.findIndex(({ id }) => id === level.id) - 1];
  return trainings.find(
    (one) =>
      one.levelId === below?.id &&
      !one.nextId &&
      plain(one.name) === plain(name),
  );
}
