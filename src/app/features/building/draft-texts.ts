import { Response } from '@core/api-client';
import { nameOf } from '@shared/person-name';
import { listed } from '@shared/texts';

import { dayName, writeMinute } from '../timetable/schedule';

export type Board = Response<'lessons.index'>;
export type Lesson = Board['lessons'][number];
export type DraftCourse = Board['courses'][number];
export type LessonLink = Board['links'][number];
export type Place = Response<'lesson_places.places'>[number];
export type Exchange = Response<'lesson_places.exchanges'>[number];
export type Issue = Response<'lesson_places.issues'>[number];
export type Choices = Response<'schedules.choices'>;
export type Slot = Response<'school_hours.slots'>['slots'][number];

/** What the week on the page belongs to */
export type OwnerKind = 'class' | 'teacher' | 'room';
export interface WeekOwner {
  kind: OwnerKind;
  id: string;
}

/** A day of 2027 for each weekday, only to write its name */
const nameDay = (weekday: number) => dayName(`2027-03-0${weekday}`);

/** "Jeudi 8 h 55" */
export const writePlace = ({
  weekday,
  startMinute,
}: {
  weekday: number;
  startMinute: number;
}) => `${nameDay(weekday)} ${writeMinute(startMinute)}`;

export const weekdayName = nameDay;

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** The longest first: identifiers have no order, and a new lesson must not land anywhere */
const byLength = (first: Lesson, second: Lesson) =>
  second.slotCount - first.slotCount || first.id.localeCompare(second.id);

/**
 * A draft as the page reads it: its lessons with their names, and what goes together.
 */
export class DraftBook {
  readonly lessons: Map<string, Lesson>;
  private readonly courses: Map<string, DraftCourse>;
  private readonly groups: Map<string, Choices['groups'][number]>;
  private readonly people = new Map<string, string>();
  private readonly rooms: Map<string, string>;

  constructor(
    readonly board: Board,
    choices: Choices,
  ) {
    const lessons = [...board.lessons].sort(byLength);
    this.lessons = new Map(lessons.map((one) => [one.id, one]));
    this.courses = new Map(board.courses.map((one) => [one.id, one]));
    this.groups = new Map(choices.groups.map((one) => [one.id, one]));
    this.rooms = new Map(choices.rooms.map(({ id, name }) => [id, name]));
    for (const { teachers } of board.courses)
      for (const { teacher } of teachers)
        this.people.set(teacher.id, nameOf(teacher));
  }

  courseOf({ courseId }: Lesson) {
    return this.courses.get(courseId)!;
  }

  /** A course that was deleted since still has lessons in the past */
  subjectOf(courseId: string) {
    return this.courses.get(courseId)?.subject.name ?? 'Un enseignement';
  }

  courseGroups(courseId: string) {
    const groups = this.courses.get(courseId)?.groups ?? [];
    return listed(groups.map(({ name }) => name));
  }

  groupIdsOf(lesson: Lesson) {
    return lesson.groupIds ?? this.courseOf(lesson).groups.map(({ id }) => id);
  }

  /** The classes of its pupils, those of a group included */
  classIdsOf(lesson: Lesson) {
    const ids = this.groupIdsOf(lesson).flatMap(
      (id) => this.groups.get(id)?.classIds ?? [id],
    );
    return [...new Set(ids)];
  }

  teacherIdsOf(lesson: Lesson) {
    const { startsOn, endsOn } = this.board.timetable;
    const { teachers } = this.courseOf(lesson);
    const present = teachers.filter(
      (one) =>
        one.startsOn <= endsOn &&
        (one.endsOn === null || one.endsOn >= startsOn),
    );
    return (
      lesson.teacherIds ?? [
        ...new Set(present.map(({ teacher }) => teacher.id)),
      ]
    );
  }

  groupName(id: string) {
    const known = this.groups.get(id)?.name;
    if (known) return known;
    const all = this.board.courses.flatMap(({ groups }) => groups);
    return all.find((group) => group.id === id)?.name ?? 'Un groupe';
  }

  roomName = (id: string) => this.rooms.get(id) ?? 'Une salle';
  personName = (id: string) => this.people.get(id) ?? 'Un professeur';

  groupsText(lesson: Lesson) {
    return listed(this.groupIdsOf(lesson).map((id) => this.groupName(id)));
  }

  teachersText(lesson: Lesson) {
    const names = this.teacherIdsOf(lesson).map(this.personName);
    return listed(names) || 'Sans professeur';
  }

  roomsText({ roomIds }: Lesson) {
    return roomIds.map(this.roomName).join(', ');
  }

  /** "Mathématiques, 2de B" */
  nameOf(lesson: Lesson) {
    return `${this.courseOf(lesson).subject.name}, ${this.groupsText(lesson)}`;
  }

  belongsTo(lesson: Lesson, { kind, id }: WeekOwner) {
    switch (kind) {
      case 'class':
        return (
          this.groupIdsOf(lesson).includes(id) ||
          this.classIdsOf(lesson).includes(id)
        );
      case 'teacher':
        return this.teacherIdsOf(lesson).includes(id);
      case 'room':
        return lesson.roomIds.includes(id);
    }
  }

  /** The lessons that move with this one, itself first */
  blockOf(id: string): Lesson[] {
    const block = new Set([id]);
    for (const member of block)
      for (const { kind, isRequired, lessonIds } of this.board.links)
        if (kind === 'together' && isRequired && lessonIds.includes(member))
          for (const other of lessonIds) block.add(other);
    return [...block].flatMap((member) => this.lessons.get(member) ?? []);
  }

  /** Why a place is bad, or what is wrong, said from the side of some lessons */
  describe({ code, targetId, lessonIds }: Issue, ownIds: string[]): string {
    const others = lessonIds
      .filter((id) => !ownIds.includes(id))
      .flatMap((id) => this.lessons.get(id) ?? []);
    const other = others.at(0);
    const own = ownIds.flatMap((id) => this.lessons.get(id) ?? []);
    const target = targetId ? this.targetName(targetId) : this.pupilsOf(own);
    switch (code) {
      case 'teacher_busy':
        return other
          ? `${target} a déjà ${this.groupsText(other)}.`
          : `${target} a deux cours en même temps.`;
      case 'pupils_busy': {
        if (!other) return 'Des élèves ont deux cours en même temps.';
        const mine = new Set(own.flatMap((one) => this.classIdsOf(one)));
        const shared = this.classIdsOf(other).filter((id) => mine.has(id));
        const subject = this.courseOf(other).subject.name;
        return shared.length === 1
          ? `${this.groupName(shared[0])} a déjà ${subject}.`
          : `Des élèves ont déjà ${subject}.`;
      }
      case 'room_busy':
        return other
          ? `La salle ${target} est prise par ${this.groupsText(other)}.`
          : `La salle ${target} est prise.`;
      case 'no_room_left':
        return 'Aucune salle de ce type n’est libre.';
      case 'teacher_gone':
        return `${target} n’a plus cet enseignement.`;
      case 'unavailable':
        return `${capital(target)} est indisponible.`;
      case 'day_minutes':
        return `Trop d’heures ce jour-là pour ${target}.`;
      case 'half_day_minutes':
        return `Trop d’heures cette demi-journée pour ${target}.`;
      case 'day_span':
        return `Journée trop longue pour ${target}.`;
      case 'first_start':
        return `Commence trop tôt pour ${target}.`;
      case 'last_end':
        return `Finit trop tard pour ${target}.`;
      case 'free_half_days':
        return `Pas assez de demi-journées libres pour ${target}.`;
      case 'worked_half_days':
        return `Trop de demi-journées de cours pour ${target}.`;
      case 'subject_day':
        return 'Trop de cours de cette matière ce jour-là.';
      case 'gap_before':
      case 'gap_day':
      case 'gap_half_day':
      case 'gap_no_follow':
      case 'gap_two_days':
        return other
          ? `Trop près du cours de ${this.courseOf(other).subject.name}.`
          : 'Deux matières sont trop proches.';
      case 'lunch':
        return `Pas assez de temps pour le repas, pour ${target}.`;
      case 'recess':
        return 'Cette séance traverse une récréation.';
      case 'start':
        return 'Cette séance commence au milieu d’une heure de cours.';
      case 'travel':
        return `Pas assez de temps pour changer de site, pour ${target}.`;
      case 'link_together':
        return 'Ces séances doivent avoir lieu en même temps.';
      case 'link_follow':
        return 'Ces séances doivent se suivre.';
      case 'link_no_follow':
        return 'Ces séances ne doivent pas se suivre.';
      case 'link_same_day':
        return 'Ces séances doivent avoir lieu le même jour.';
      case 'link_different_days':
        return 'Ces séances doivent avoir lieu des jours différents.';
      case 'link_ordered':
        return 'Ces séances ne sont pas dans l’ordre demandé.';
    }
  }

  /** Only the room is in the way: the person can choose another */
  needsRoom({ state, issues }: Place) {
    const blocking = issues.filter(({ level }) => level !== 'wished');
    return (
      state === 'impossible' &&
      blocking.every(
        ({ code, targetId }) =>
          code === 'room_busy' ||
          (code === 'unavailable' && !!targetId && this.rooms.has(targetId)),
      )
    );
  }

  /** The most serious first, each said once */
  reasonsOf(issues: Issue[], ownIds: string[]) {
    const ranks = { conflict: 0, required: 1, wished: 2 };
    const sorted = [...issues].sort(
      (first, second) => ranks[first.level] - ranks[second.level],
    );
    return [...new Set(sorted.map((issue) => this.describe(issue, ownIds)))];
  }

  /** The API never says which pupils: their class, when there is only one */
  private pupilsOf(lessons: Lesson[]) {
    const ids = [...new Set(lessons.flatMap((one) => this.classIdsOf(one)))];
    return ids.length === 1 ? this.groupName(ids[0]) : 'des élèves';
  }

  private targetName(id: string) {
    return (
      this.people.get(id) ??
      this.rooms.get(id) ??
      this.groups.get(id)?.name ??
      'la classe'
    );
  }
}

/** The week when a lesson takes place, when it is not every week */
export const weekOf = ({ weeks, placedWeek }: Lesson) => {
  const letter = placedWeek ?? (weeks === 'a' || weeks === 'b' ? weeks : null);
  return letter ? (letter.toUpperCase() as 'A' | 'B') : undefined;
};

const STATE_RANKS = { free: 0, discouraged: 1, impossible: 2 };

/** Best places first: nothing against them, then few things, then the first of the week */
export const byWorth = (first: Place, second: Place) =>
  STATE_RANKS[first.state] - STATE_RANKS[second.state] ||
  first.issues.length - second.issues.length ||
  first.weekday - second.weekday ||
  first.startMinute - second.startMinute ||
  (first.week ?? '').localeCompare(second.week ?? '');

export const keyOf = ({
  weekday,
  startMinute,
  week,
}: Pick<Place, 'weekday' | 'startMinute' | 'week'>) =>
  [weekday, startMinute, week ?? ''].join(' ');
