import { COURSE_CHANGES } from '@gadia/aether-ui';
import {
  DetailFact,
  ItemPreview,
  ItemStatus,
} from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';
import { counted, listed } from '@shared/texts';

import {
  awaitsRoom,
  changesOf,
  fullDay,
  headingOf,
  Lesson,
  OwnerKind,
  subjectOf,
  writeMinute,
} from './schedule';

/** The lesson with what can be done to it, for those who can change it */
export type OpenLesson = Response<'days.lesson'>;
export type FreeRoom = Response<'days.rooms'>['rooms'][number];

/** What a step tells once it is done */
export interface StepResult {
  text: string;

  /** What could not be changed. Empty when everything was. */
  left: string;
}

const names = (rows: { name: string }[]) =>
  listed(rows.map(({ name }) => name));
function roomless(lesson: Lesson) {
  if (lesson.isRoomPending) return 'Salle à confirmer';
  return awaitsRoom(lesson)
    ? `Salle à choisir (${lesson.roomType})`
    : 'Sans salle';
}
const missingPeople = ({ subject }: Lesson) =>
  subject.isGeneric ? 'Sans intervenant' : 'Professeur à venir';
const people = (rows: Lesson['teachers']) =>
  listed(rows.map((one) => `${one.firstName} ${one.lastName}`));

/** "de 10 h 05 à 11 h" */
const hoursOf = (one: { startMinute: number; endMinute: number }) =>
  `${writeMinute(one.startMinute)} à ${writeMinute(one.endMinute)}`;

/** "Jeudi 11 mars, 10 h 05 à 11 h" */
export const whenOf = (lesson: Lesson) =>
  `${fullDay(lesson.date)}, ${hoursOf(lesson)}`;

/** Every change, where the timetable only has room for one. A preview says them in a few words. */
export const statusesOf = (
  lesson: Lesson,
  owner: OwnerKind,
  isShort = false,
): ItemStatus[] =>
  changesOf(lesson, owner).map(({ kind, short, text }) => ({
    label: isShort ? short : text,
    icon: COURSE_CHANGES[kind].icon,
    tone: COURSE_CHANGES[kind].tone,
  }));

/** What to read of a lesson without opening it. The detail says all of it too. */
export function previewOf(lesson: Lesson, owner: OwnerKind): ItemPreview {
  const [rooms, teachers, groups] = [
    names(lesson.rooms),
    people(lesson.teachers),
    names(lesson.groups),
  ];
  return {
    title: subjectOf(lesson),
    lines: [
      { icon: 'clock', text: hoursOf(lesson) } as const,
      { icon: 'map-pin', text: rooms || roomless(lesson) } as const,
      ...(owner !== 'teacher'
        ? [{ icon: 'user', text: teachers || missingPeople(lesson) } as const]
        : []),
      ...(owner !== 'pupil' && groups
        ? [{ icon: 'users', text: groups } as const]
        : []),
      ...(lesson.note
        ? [{ icon: 'note-pencil', text: lesson.note } as const]
        : []),
    ],
    statuses: statusesOf(lesson, owner, true),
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
            planned.date === lesson.date
              ? ''
              : fullDay(planned.date).toLowerCase(),
            hoursOf(planned),
          ]
            .filter(Boolean)
            .join(', ')
        : undefined,
    },
    {
      label: 'Salle',
      icon: 'map-pin',
      value: names(lesson.rooms) || roomless(lesson),
    },
    {
      label: `${lesson.subject.isGeneric ? 'Intervenant' : 'Professeur'}${lesson.teachers.length > 1 ? 's' : ''}`,
      icon: 'user',
      value:
        people(lesson.teachers) ||
        (lesson.subject.isGeneric ? 'Aucun' : 'À venir'),
      was: people(lesson.replacedTeachers) || undefined,
    },
    owner !== 'pupil' &&
      groups !== '' && { label: 'Classe', icon: 'users', value: groups },
    pupilCount !== undefined && {
      label: 'Élèves',
      icon: 'student',
      value: String(pupilCount),
    },
    lesson.note !== null && {
      label: 'Mot aux élèves',
      icon: 'note-pencil',
      value: lesson.note,
    },
  ];
  return facts.filter((fact) => fact !== false);
}

/** The heading of the detail: the subject, whatever stands out on the timetable */
export const titleOf = (lesson: Lesson, owner: OwnerKind) =>
  owner === 'teacher' && headingOf(lesson, owner).detail
    ? `${subjectOf(lesson)}, ${headingOf(lesson, owner).subject}`
    : subjectOf(lesson);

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

type Skipped = Response<'day_changes.change_rooms'>['skipped'];

const REASONS: Record<Skipped[number]['reason'], string> = {
  changed: 'déjà changé',
  taken: 'pris à cette heure',
  refused: 'pas possible',
};

/**
 * The weeks where the same change could not be made. Empty when it was made everywhere. "was" is
 * what these lessons keep.
 */
export function describeSkipped(skipped: Skipped, was?: string) {
  if (!skipped.length) return '';
  const days = skipped.map(
    ({ day, reason }) => `${fullDay(day).toLowerCase()} (${REASONS[reason]})`,
  );
  const count = was
    ? `${counted(skipped.length, 'cours garde', 'cours gardent')} ${was}`
    : counted(
        skipped.length,
        'cours reste comme avant',
        'cours restent comme avant',
      );
  return `${count} : ${listed(days)}.`;
}

type Duty = Response<'schedules.teacher'>['duties'][number];

/** "Jury : mardi 9 mars, 14 h à 16 h" */
export function describeDuty(duty: Duty) {
  const { title, startsOn, endsOn, startMinute, endMinute } = duty;
  const [first, last] = [startsOn, endsOn].map((day) =>
    fullDay(day).toLowerCase(),
  );
  return startsOn === endsOn
    ? `${title} : ${first}, ${hoursOf({ startMinute, endMinute })}`
    : `${title} : du ${first} à ${writeMinute(startMinute)} au ${last} à ${writeMinute(endMinute)}`;
}
