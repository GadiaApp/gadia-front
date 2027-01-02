import { Response } from '@core/api-client';
import { counted, oneOf } from '@shared/texts';

import { byText } from './group-texts';

export type Classes = Response<'classes.show'>;
export type ClassPlan = NonNullable<Classes['plan']>;
export type Priority = Classes['priorities'][number];
export type OptionRule = Classes['rules'][number];
export type Places = Map<string, string | null>;

export interface Problem {
  key: string;
  classId: string;
  priority: Priority;
  text: string;
}

/** How to name what the texts talk about */
export interface Names {
  pupil: (id: string) => string;
  subject: (id: string) => string;
}

/** Classes that differ by fewer pupils than this are about the same size */
const MOST_APART = 5;

export const PRIORITY_TEXTS: Record<Priority, { label: string; hint: string }> =
  {
    options: {
      label: 'Options',
      hint: 'Chaque option dans les classes que vous avez choisies.',
    },
    apart: {
      label: 'Élèves à séparer',
      hint: 'Ceux qu’il ne faut pas mettre ensemble.',
    },
    together: {
      label: 'Élèves à réunir',
      hint: 'Ceux que vous souhaitez ensemble.',
    },
    behaviour: {
      label: 'Comportements répartis',
      hint: 'D’après les punitions et sanctions de cette année.',
    },
    sizes: {
      label: 'Effectifs équilibrés',
      hint: 'À peu près autant d’élèves partout.',
    },
  };

/** The trainings that no class takes, with how many pupils they have */
export function findHomeless(
  pupils: Pick<Classes['pupils'][number], 'trainingId'>[],
  trainingsOfClasses: string[][],
) {
  if (trainingsOfClasses.some((ids) => !ids.length)) return [];
  const open = new Set(trainingsOfClasses.flat());
  const counts = new Map<string, number>();
  for (const { trainingId } of pupils)
    if (trainingId && !open.has(trainingId))
      counts.set(trainingId, (counts.get(trainingId) ?? 0) + 1);
  return [...counts].map(([trainingId, count]) => ({ trainingId, count }));
}

export const placesOf = ({ pupils }: Pick<ClassPlan, 'pupils'>): Places =>
  new Map(pupils.map(({ id, classId }) => [id, classId]));

const without = <Value>(places: Map<string, Value | null>) =>
  [...places].filter((one): one is [string, Value] => one[1] !== null);

/** Different specialities among the pupils of each class */
export function countElectives({ pupils }: Classes, places: Places) {
  const found = new Map<string, Set<string>>();
  for (const { id, subjectIds } of pupils) {
    const classId = places.get(id);
    if (!classId) continue;
    const known = found.get(classId) ?? new Set();
    for (const subjectId of subjectIds) known.add(subjectId);
    found.set(classId, known);
  }
  return new Map([...found].map(([id, subjects]) => [id, subjects.size]));
}

/** Pupils of each class who follow an option */
export function countOption(
  { pupils }: Classes,
  places: Places,
  subjectId: string,
) {
  const counts = new Map<string, number>();
  for (const { id, optionIds } of pupils) {
    const classId = places.get(id);
    if (classId && optionIds.includes(subjectId))
      counts.set(classId, (counts.get(classId) ?? 0) + 1);
  }
  return counts;
}

export function countPlaces(places: Places) {
  const counts = new Map<string, number>();
  for (const [, classId] of without(places))
    counts.set(classId, (counts.get(classId) ?? 0) + 1);
  return counts;
}

function findOptionProblems(data: Classes, places: Places, names: Names) {
  const className = new Map(data.classes.map(({ id, name }) => [id, name]));
  return data.rules.flatMap(({ subjectId, classIds, maxClasses }) => {
    const option = names.subject(subjectId);
    if (classIds.length) {
      const where = oneOf(classIds.map((id) => className.get(id) ?? ''));
      return data.pupils
        .filter(({ id, optionIds }) => {
          const classId = places.get(id);
          const isFollowed = optionIds.includes(subjectId);
          return isFollowed && classId && !classIds.includes(classId);
        })
        .map(({ id }) => ({
          key: `option ${id} ${subjectId}`,
          classId: places.get(id)!,
          text: `${names.pupil(id)} a l’option ${option}. Elle se fait en ${where}.`,
        }));
    }
    const counts = [...countOption(data, places, subjectId)];
    if (!maxClasses || counts.length <= maxClasses) return [];
    const [[classId]] = counts.sort((a, b) => a[1] - b[1]);
    return [
      {
        key: `gather ${subjectId}`,
        classId,
        text: `${option} est dans ${counts.length} classes. Vous en vouliez ${maxClasses} au plus.`,
      },
    ];
  });
}

function findWishProblems(
  { classes, wishes }: Classes,
  places: Places,
  names: Names,
): Problem[] {
  return wishes.flatMap((wish): Problem[] => {
    const { id, kind } = wish;
    const [one, other] = wish.pupilIds;
    const [here, there] = [places.get(one), places.get(other)];
    if (!here || !there) return [];
    const pair = `${names.pupil(one)} et ${names.pupil(other)}`;
    const base = { key: `wish ${id}`, classId: here };
    if (kind === 'together') {
      const name = classes.find((known) => known.id === there)?.name ?? '';
      const text = `${pair} ne sont pas réunis. ${names.pupil(other)} est en ${name}.`;
      return here === there ? [] : [{ ...base, priority: 'together', text }];
    }
    const wanted = kind === 'never' ? 'ne jamais les réunir' : 'l’éviter';
    const text = `${pair} sont ensemble. Vous vouliez ${wanted}.`;
    return here === there ? [{ ...base, priority: 'apart', text }] : [];
  });
}

/** Everything that the school wanted and that these places do not respect, in words */
export function findProblems(
  data: Classes,
  places: Places,
  names: Names,
): Problem[] {
  const electives = countElectives(data, places);
  const counts = countPlaces(places);
  const ofClasses = data.classes.flatMap(({ id, name, maxSize }) => {
    const [subjects, size] = [electives.get(id) ?? 0, counts.get(id) ?? 0];
    const most = data.maxElectives;
    return [
      ...(most && subjects > most
        ? [
            {
              key: `electives ${id}`,
              classId: id,
              priority: 'options' as const,
              text: `${name} a ${subjects} spécialités différentes. Vous en vouliez ${most} au plus.`,
            },
          ]
        : []),
      ...(size > maxSize
        ? [
            {
              key: `size ${id}`,
              classId: id,
              priority: 'sizes' as const,
              text: `${name} a ${counted(size, 'élève')}. Son maximum est ${maxSize}.`,
            },
          ]
        : []),
    ];
  });
  return [
    ...findOptionProblems(data, places, names).map((one) => ({
      ...one,
      priority: 'options' as const,
    })),
    ...findWishProblems(data, places, names),
    ...ofClasses,
  ];
}

/** What each other class would break or repair for a pupil, the best one first */
export function comparePlaces(
  data: Classes,
  places: Places,
  pupilId: string,
  names: Names,
) {
  const before = findProblems(data, places, names);
  const known = new Set(before.map(({ key }) => key));
  const counts = countPlaces(places);
  return data.classes
    .filter(({ id }) => id !== places.get(pupilId))
    .map(({ id, name }) => {
      const after = findProblems(data, new Map(places).set(pupilId, id), names);
      const left = new Set(after.map(({ key }) => key));
      return {
        classId: id,
        name,
        size: counts.get(id) ?? 0,
        broken: after.filter(({ key }) => !known.has(key)),
        repaired: before.filter(({ key }) => !left.has(key)).length,
      };
    })
    .sort(
      (a, b) =>
        a.broken.length - b.broken.length ||
        a.size - b.size ||
        byText(a.name, b.name),
    );
}

export function areBalanced({ classes }: Classes, places: Places) {
  const counts = countPlaces(places);
  const sizes = classes.map(({ id }) => counts.get(id) ?? 0);
  return Math.max(0, ...sizes) - Math.min(...sizes) <= MOST_APART;
}
