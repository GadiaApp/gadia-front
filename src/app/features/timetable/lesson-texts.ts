import { COURSE_CHANGES } from '@gadia/aether-ui';
import {
  DetailFact,
  ItemPreview,
  ItemStatus,
} from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';
import { counted, listed } from '@shared/texts';

import {
  changeOf,
  fullDay,
  headingOf,
  Lesson,
  OwnerKind,
  writeMinute,
} from './schedule';

/** The lesson with what can be done to it, for those who can change it */
export type OpenLesson = Response<'days.lesson'>;
export type FreeRoom = Response<'days.rooms'>['rooms'][number];

const names = (rows: { name: string }[]) =>
  listed(rows.map(({ name }) => name));
const people = (rows: Lesson['teachers']) =>
  listed(rows.map((one) => `${one.firstName} ${one.lastName}`));

/** "de 10 h 05 à 11 h" */
const hoursOf = (one: { startMinute: number; endMinute: number }) =>
  `${writeMinute(one.startMinute)} à ${writeMinute(one.endMinute)}`;

/** "Jeudi 11 mars, 10 h 05 à 11 h" */
export const whenOf = (lesson: Lesson) =>
  `${fullDay(lesson.date)}, ${hoursOf(lesson)}`;

export function statusOf(
  lesson: Lesson,
  owner: OwnerKind,
): ItemStatus | undefined {
  const change = changeOf(lesson, owner);
  if (!change) return undefined;
  return {
    label: change.text,
    icon: COURSE_CHANGES[change.kind].icon,
    tone: change.kind === 'cancelled' ? 'neutral' : 'info',
  };
}

/** What to read of a lesson without opening it. The detail says all of it too. */
export function previewOf(lesson: Lesson, owner: OwnerKind): ItemPreview {
  const [rooms, teachers, groups] = [
    names(lesson.rooms),
    people(lesson.teachers),
    names(lesson.groups),
  ];
  return {
    title: lesson.subject.name,
    lines: [
      { icon: 'clock', text: hoursOf(lesson) } as const,
      { icon: 'map-pin', text: rooms || 'Sans salle' } as const,
      ...(owner !== 'teacher'
        ? [{ icon: 'user', text: teachers || 'Professeur à venir' } as const]
        : []),
      ...(owner !== 'pupil' && groups
        ? [{ icon: 'users', text: groups } as const]
        : []),
    ],
    status: statusOf(lesson, owner),
  };
}

/**
 * Everything about a lesson. The number of pupils is only for those who can change it: the
 * timetable of a pupil never has it.
 */
export function factsOf(
  lesson: Lesson,
  owner: OwnerKind,
  pupilCount?: number,
): DetailFact[] {
  const { planned } = lesson;
  const groups = names(lesson.groups);
  const facts: (DetailFact | false)[] = [
    {
      label: 'Horaire',
      icon: 'clock',
      value: hoursOf(lesson),
      was: planned
        ? [
            planned.date === lesson.date ? '' : fullDay(planned.date),
            hoursOf(planned),
          ]
            .filter(Boolean)
            .join(', ')
        : undefined,
    },
    {
      label: 'Salle',
      icon: 'map-pin',
      value: names(lesson.rooms) || 'Sans salle',
    },
    {
      label: lesson.teachers.length > 1 ? 'Professeurs' : 'Professeur',
      icon: 'user',
      value: people(lesson.teachers) || 'À venir',
      was: people(lesson.replacedTeachers) || undefined,
    },
    owner !== 'pupil' &&
      groups !== '' && { label: 'Classe', icon: 'users', value: groups },
    pupilCount !== undefined && {
      label: 'Élèves',
      icon: 'student',
      value: String(pupilCount),
    },
  ];
  return facts.filter((fact) => fact !== false);
}

/** The heading of the detail: the subject, whatever stands out on the timetable */
export const titleOf = (lesson: Lesson, owner: OwnerKind) =>
  owner === 'teacher' && headingOf(lesson, owner).detail
    ? `${lesson.subject.name}, ${headingOf(lesson, owner).subject}`
    : lesson.subject.name;

/** Why some actions are not there. It is said before anybody looks for them. */
export function limitOf({ lesson, actions }: OpenLesson) {
  if (lesson.isCalled && actions.length > 0)
    return 'L’appel est fait. Vous pouvez seulement changer de salle.';
  if (lesson.isCalled || (lesson.hasBegun && actions.length === 0))
    return 'Ce cours a déjà commencé. Vous ne pouvez plus le changer.';
  return '';
}

/**
 * The free rooms by what they offer. Too small ones come last: they can be chosen, once the
 * person has seen what is missing.
 */
export function sortRooms(rooms: FreeRoom[], pupilCount: number) {
  const isSmall = ({ capacity }: FreeRoom) =>
    capacity !== null && capacity < pupilCount;
  const large = rooms.filter((room) => !isSmall(room));
  return [
    { label: 'Du bon type', rooms: large.filter((one) => one.hasRightType) },
    {
      label: 'D’un autre type',
      rooms: large.filter((one) => !one.hasRightType),
    },
    { label: 'Trop petites', rooms: rooms.filter(isSmall) },
  ].filter((group) => group.rooms.length > 0);
}

/** "Il manque 10 places pour 30 élèves." Empty when everybody has a seat. */
export function missingSeats(room: FreeRoom | undefined, pupilCount: number) {
  const missing = pupilCount - (room?.capacity ?? pupilCount);
  if (missing <= 0) return '';
  return `Il manque ${counted(missing, 'place')} pour ${counted(pupilCount, 'élève')}.`;
}
