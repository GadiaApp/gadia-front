import { Response } from '@core/api-client';
import { Training } from '@features/trainings/training-texts';

export type Orientation = Response<'orientations.index'>[number];
export type Asked = Orientation['finals'][number];
export type Stage = 'intention' | 'final';

/** As many as the API keeps for a stage */
export const MOST_REQUESTS = 10;

/** With an intention, a pupil can still hesitate between more specialities than they will take */
export const MOST_INTENDED = 6;

export const askedAt = (
  orientation: Orientation | undefined,
  stage: Stage,
): Asked[] =>
  (stage === 'final' ? orientation?.finals : orientation?.intentions) ?? [];

const markOf = (requests: Asked[]) =>
  JSON.stringify(
    requests.map(({ trainingId, subjectIds }) => [
      trainingId,
      [...subjectIds].sort(),
    ]),
  );

/** What all these pupils ask, or null when they do not ask the same */
export function findShared(lists: Asked[][]): Asked[] | null {
  const marks = new Set(lists.map(markOf));
  return marks.size === 1 ? lists[0] : null;
}

/** The stage that is being filled in: the intentions, until one of the pupils has a final request */
export const findStage = (orientations: (Orientation | undefined)[]): Stage =>
  orientations.some((one) => one?.intentions.length) &&
  !orientations.some((one) => one?.finals.length)
    ? 'intention'
    : 'final';

/** Why these requests cannot be saved yet */
export function findLack(
  requests: Asked[],
  trainings: Training[],
  stage: Stage,
  most: number,
) {
  for (const [index, { trainingId, subjectIds }] of requests.entries()) {
    const training = trainings.find(({ id }) => id === trainingId);
    if (!training) return `Choisissez la formation du vœu ${index + 1}.`;
    const isShort = stage === 'final' && subjectIds.length !== most;
    if (training.hasElectives && isShort)
      return `Choisissez ${most} spécialités pour le vœu ${index + 1}.`;
  }
  return '';
}

/** Puts a request one place higher */
export function raise<Item>(list: Item[], index: number) {
  const next = [...list];
  [next[index - 1], next[index]] = [next[index], next[index - 1]];
  return next;
}
