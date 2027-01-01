import { Response } from '@core/api-client';
import { counted, listed } from '@shared/texts';

export type Level = Response<'levels.index'>[number];
export type Subject = Response<'subjects.index'>[number];
export type PupilChoice = Response<'choices.index'>[number];
export type Electives = Response<'electives.show'>;
export type Plan = NonNullable<Electives['plan']>;
export type Offer = Electives['offers'][number];
export type Unplaced = Plan['unplaced'][number];

const french = new Intl.Collator('fr', { numeric: true });
export const byText = (a: string, b: string) => french.compare(a, b);

/** Specialities of a pupil. With one more block than that, everybody has a free one */
const MOST_CHOSEN = 3;
export const countChosen = (blocks: number | null) =>
  Math.min(blocks ?? MOST_CHOSEN, MOST_CHOSEN);

/** Combinations that so few pupils chose are hard to place */
const RARE = 2;

/**
 * The pupils who will be in a level: as they said, or as their class of the year to come says, or
 * else those of the level just below.
 */
export function pupilsOf(pupils: PupilChoice[], levels: Level[], id: string) {
  const rank = levels.findIndex((level) => level.id === id);
  const below = rank > 0 ? levels[rank - 1].id : null;
  return pupils.filter(({ choice, nextClass, formerClass }) => {
    const known = choice?.levelId ?? nextClass?.levelId;
    return known
      ? known === id
      : below !== null && formerClass?.levelId === below;
  });
}

/** The level that the page opens on: the one with the most choices, or else the second one */
export function firstLevel(pupils: PupilChoice[], levels: Level[]) {
  const counts = levels.map(
    ({ id }) => pupils.filter(({ choice }) => choice?.levelId === id).length,
  );
  const most = Math.max(0, ...counts);
  return most ? levels[counts.indexOf(most)] : (levels[1] ?? levels[0]);
}

export interface Combination {
  key: string;
  name: string;
  count: number;
  isRare: boolean;
}

export const keyOf = (subjectIds: string[]) => [...subjectIds].sort().join(' ');

/** What the pupils chose together, the most frequent first */
export function combine(
  pupils: PupilChoice[],
  nameOf: (ids: string[]) => string,
): Combination[] {
  const counts = new Map<string, { ids: string[]; count: number }>();
  for (const { choice } of pupils) {
    if (!choice) continue;
    const key = keyOf(choice.subjectIds);
    const known = counts.get(key) ?? { ids: choice.subjectIds, count: 0 };
    counts.set(key, { ...known, count: known.count + 1 });
  }
  return [...counts]
    .map(([key, { ids, count }]) => ({
      key,
      name: nameOf(ids),
      count,
      isRare: count <= RARE,
    }))
    .sort((a, b) => b.count - a.count || byText(a.name, b.name));
}

/** What is typed for a subject: null while a box is empty */
export interface OfferDraft {
  minSize: number | null;
  maxSize: number | null;
  maxTogether: number | null;
}

/** How many groups a subject needs, or what is wrong with its sizes */
export function describeNeed(
  count: number,
  { minSize, maxSize, maxTogether }: OfferDraft,
  blocks: number,
): { text: string; isProblem: boolean } {
  if (!minSize || !maxSize || !maxTogether)
    return { text: 'Réglage manquant', isProblem: true };
  if (minSize > maxSize)
    return { text: 'Le minimum dépasse le maximum', isProblem: true };
  if (!count) return { text: 'Aucun élève', isProblem: false };
  const groups = Math.ceil(count / maxSize);
  if (groups > blocks * maxTogether)
    return {
      text: `Il faut ${counted(groups, 'groupe')}, et ${blocks * maxTogether} au plus sont possibles`,
      isProblem: true,
    };
  const each = `${counted(groups, 'groupe')}, environ ${counted(Math.round(count / groups), 'élève')}${groups > 1 ? ' chacun' : ''}`;
  return count < minSize
    ? { text: `${each}. C’est moins que le minimum`, isProblem: true }
    : { text: each, isProblem: false };
}

/** Sizes to start from, when nobody has set anything for a level */
export function guessOffer(count: number, blocks: number): OfferDraft {
  const maxSize = 35;
  const groups = Math.ceil(count / maxSize);
  return {
    minSize: 10,
    maxSize,
    maxTogether: Math.max(1, Math.ceil(groups / blocks)),
  };
}

export const blockName = (block: number) => `bloc ${block + 1}`;

/** Why a pupil has no place, in words */
export function describeReason(
  { hasPlace, reason }: Unplaced,
  nameOf: (id: string) => string,
) {
  if (hasPlace || !reason) return 'Une place est maintenant possible.';
  const names = reason.subjects.map(({ subjectId }) => nameOf(subjectId));
  switch (reason.code) {
    case 'no_group':
      return `Aucun groupe de ${names.join(', ni de ')}.`;
    case 'same_block':
      return `${listed(names)} n’existent que dans le ${blockName(reason.subjects[0].block!)}. Ils ont cours en même temps.`;
    case 'full':
      return `${listed(
        reason.subjects.map(
          ({ block }, index) =>
            `${names[index]} est complet dans le ${blockName(block!)}`,
        ),
      )}.`;
    default:
      return 'Ses matières tombent en même temps.';
  }
}

/** How full a group is */
export function describeRoom(count: number, offer: Offer | undefined) {
  if (!offer) return { text: '', isLow: false };
  const left = offer.maxSize - count;
  if (left <= 0) return { text: 'Complet', isLow: false };
  return count < offer.minSize
    ? { text: `Sous le minimum de ${offer.minSize}`, isLow: true }
    : { text: counted(left, 'place libre', 'places libres'), isLow: false };
}
