import { CourseChange } from '@gadia/aether-ui';
import {
  ScheduleClosure,
  ScheduleLesson,
  ScheduleSlot,
} from '@gadia/aether-ui/timetable';

import { Response } from '@core/api-client';
import { formatShortDay, formatSpan } from '@shared/dates';
import { listed } from '@shared/texts';

export type Detention = Response<'schedules.pupil'>['detentions'][number];

/** The detentions only come with the timetable of a pupil */
export type Schedule = Response<'schedules.teacher'> & {
  detentions?: Detention[];
};
export type Lesson = Schedule['lessons'][number];
type Closure = Schedule['closures'][number];

/** Whose timetable is read */
export type OwnerKind = 'pupil' | 'group' | 'teacher' | 'room';

/** Day and minute, at the time of the device */
export interface Moment {
  day: string;
  minute: number;
}

export const DAY_NAMES = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
];

const WORKING_DAYS = [1, 2, 3, 4, 5];

export function momentOf(date: Date): Moment {
  return {
    day: date.toLocaleDateString('sv'),
    minute: date.getHours() * 60 + date.getMinutes(),
  };
}

export function addDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** From 1, a Monday, to 7 */
export const weekdayOf = (day: string) =>
  new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

export const mondayOf = (day: string) => addDays(day, 1 - weekdayOf(day));

const isDay = (text: string | undefined): text is string =>
  /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') && !Number.isNaN(Date.parse(text!));

/** The day of an address, when it is a real one */
export const readDay = (text: string | undefined) =>
  isDay(text) ? text : undefined;

export const dayName = (day: string) => DAY_NAMES[weekdayOf(day) - 1];

/** "Mardi 9 mars" */
export const fullDay = (day: string) =>
  `${dayName(day)} ${formatShortDay(day)}`;

const SPACE = '\u00a0';

/** "8 h 05" */
export function writeMinute(minute: number) {
  const rest = minute % 60;
  const hour = `${Math.floor(minute / 60)}${SPACE}h`;
  return rest ? `${hour}${SPACE}${String(rest).padStart(2, '0')}` : hour;
}

/** "à 7 h 38", "demain à 7 h", "lundi à 7 h", "mardi 9 mars à 7 h 38" */
export function writeMoment(date: string, now: Moment) {
  const { day, minute } = momentOf(new Date(date));
  const hour = `à ${writeMinute(minute)}`;
  if (day === now.day) return hour;
  if (day === addDays(now.day, 1)) return `demain ${hour}`;
  const isNear = day > now.day && day < addDays(now.day, 7);
  return `${(isNear ? dayName(day) : fullDay(day)).toLowerCase()} ${hour}`;
}

/** "semaine A", or nothing when the school has no weeks A and B */
export function weekLetter({ weeks }: Pick<Schedule, 'weeks'>, monday: string) {
  const week = weeks.find((one) => one.monday === monday);
  return week ? `semaine ${week.kind.toUpperCase()}` : '';
}

/** "Semaine A, du 8 au 12 mars" */
export function describeWeek(
  schedule: Pick<Schedule, 'weeks'>,
  monday: string,
  last = addDays(monday, 4),
) {
  const name = weekLetter(schedule, monday) || 'semaine';
  const separator = name === 'semaine' ? ' ' : ', ';
  const text = `${name}${separator}${formatSpan(monday, last)}`;
  return text[0].toUpperCase() + text.slice(1);
}

/** This person, this class or this room does not have the lesson that day */
const isOut = ({ isCancelled, isAway }: Lesson) => isCancelled || isAway;

const teacherNames = ({ teachers }: Lesson) =>
  listed(teachers.map((one) => `${one.firstName} ${one.lastName}`));

/** Somebody joined the usual teacher, and nobody left */
const isGivenTogether = ({ teachers, replacedTeachers }: Lesson) =>
  teachers.length > 1 && !replacedTeachers.length;

export interface Change {
  kind: CourseChange;
  /** In a few words, for a preview */
  short: string;
  /** Said next to the lesson, which already shows its room and its hour */
  text: string;
  /** Said alone, in a list */
  alone: string;
}

/** A room that is kept but not told yet is no change: the lesson already says so */
function roomChange({ rooms, hasOtherRooms, isRoomPending }: Lesson): Change[] {
  if (!hasOtherRooms || isRoomPending) return [];
  const names = listed(rooms.map(({ name }) => name));
  return [
    {
      kind: 'room',
      short: 'Salle changée',
      text: 'Salle changée',
      alone: names ? `Salle changée : ${names}` : 'Salle retirée',
    },
  ];
}

/** Where a moved lesson was, because the person looks for it there */
function timeChange({
  planned,
  date,
  startMinute,
  endMinute,
}: Lesson): Change[] {
  if (!planned) return [];
  const hours = `de ${writeMinute(planned.startMinute)} à ${writeMinute(planned.endMinute)}`;
  const isSameTime =
    planned.date === date &&
    planned.startMinute < endMinute &&
    startMinute < planned.endMinute;
  const short = isSameTime ? 'Heures changées' : 'Cours déplacé';
  const day =
    planned.date === date ? '' : `${fullDay(planned.date).toLowerCase()} `;
  const text = `${short}, prévu ${day}${hours}`;
  return [{ kind: 'moved', short, text, alone: text }];
}

/** With their id, teachers also read who gives their lesson instead */
function teacherChange(
  lesson: Lesson,
  owner: OwnerKind,
  ownerId?: string,
): Change[] {
  const names = teacherNames(lesson);
  const isGiven =
    lesson.replacedTeachers.some(({ id }) => id === ownerId) &&
    lesson.teachers.every(({ id }) => id !== ownerId);
  const describe = () => {
    if (isGiven) return names ? `Cours donné par ${names}` : 'Cours sans vous';
    if (isGivenTogether(lesson)) return 'Avec un autre professeur';
    if (owner === 'teacher') return 'Remplacement';
    return names ? `Remplacé par ${names}` : 'Sans professeur';
  };
  if (!isGiven && (lesson.isExtra || !lesson.hasOtherTeachers)) return [];
  const text = describe();
  const isReplaced = !isGiven && !isGivenTogether(lesson) && names !== '';
  const short = isReplaced ? 'Remplacement' : text;
  return [{ kind: 'substitute', short, text, alone: text }];
}

/**
 * Everything that differs from the usual week, the most important first. A lesson that does not take
 * place has nothing else to say.
 */
export function changesOf(
  lesson: Lesson,
  owner: OwnerKind,
  ownerId?: string,
): Change[] {
  if (lesson.isCancelled) {
    const text = lesson.isReplaced
      ? 'Annulé, autre cours à la place'
      : 'Annulé';
    return [{ kind: 'cancelled', short: 'Cours annulé', text, alone: text }];
  }
  if (lesson.isAway)
    return [
      {
        kind: 'cancelled',
        short: 'En sortie',
        text: 'En sortie',
        alone: 'Votre classe est en sortie',
      },
    ];
  const added: Change[] = lesson.isExtra
    ? [
        {
          kind: 'added',
          short: 'Cours ajouté',
          text: 'Cours ajouté',
          alone: 'Cours ajouté',
        },
      ]
    : [];
  return [
    ...added,
    ...teacherChange(lesson, owner, ownerId),
    ...timeChange(lesson),
    ...roomChange(lesson),
  ];
}

/** The one that a timetable has room for */
export const changeOf = (lesson: Lesson, owner: OwnerKind) =>
  changesOf(lesson, owner).at(0);

const groupNames = (lesson: Lesson, kinds = ['class', 'group']) =>
  listed(
    lesson.groups
      .filter(({ kind }) => kinds.includes(kind))
      .map(({ name }) => name),
  );

/** An extra lesson can have a name of its own, such as "Devoir commun" */
export const subjectOf = ({
  title,
  subject,
}: Pick<Lesson, 'title' | 'subject'>) => title ?? subject.name;

/**
 * What stands out on a lesson, and what is written smaller. A teacher looks for the class, and
 * the others for the subject.
 */
export function headingOf(lesson: Lesson, owner: OwnerKind) {
  const subject = subjectOf(lesson);
  if (owner === 'teacher')
    return {
      subject: groupNames(lesson) || subject,
      detail: groupNames(lesson) ? subject : undefined,
    };
  const people =
    owner !== 'pupil' && changeOf(lesson, owner)?.kind === 'substitute'
      ? ''
      : teacherNames(lesson) ||
        (lesson.subject.isGeneric ? '' : 'Professeur à venir');
  const pupils =
    owner === 'room'
      ? groupNames(lesson)
      : owner === 'group'
        ? groupNames(lesson, ['group'])
        : '';
  const isSaidByChange =
    lesson.hasOtherTeachers &&
    !isGivenTogether(lesson) &&
    !lesson.isCancelled &&
    owner === 'pupil';
  const detail = [pupils, isSaidByChange ? '' : people]
    .filter(Boolean)
    .join(', ');
  return { subject, detail: detail || undefined };
}

/**
 * The lesson of now, and the next one of the day. Nothing is said about a cancelled one.
 */
export function momentsOf(lessons: Lesson[], { day, minute }: Moment) {
  const held = lessons.filter((one) => one.date === day && !isOut(one));
  const now = held.filter(
    ({ startMinute, endMinute }) => startMinute <= minute && minute < endMinute,
  );
  const start = Math.min(
    ...held.map(({ startMinute }) => startMinute).filter((one) => one > minute),
  );
  return new Map<string, 'now' | 'next'>([
    ...held
      .filter(({ startMinute }) => startMinute === start)
      .map(({ id }) => [id, 'next'] as const),
    ...now.map(({ id }) => [id, 'now'] as const),
  ]);
}

/** The timetable only gives a type of room, and nobody has said which one yet */
export const awaitsRoom = ({
  roomType,
  rooms,
  isRoomPending,
}: Pick<Lesson, 'roomType' | 'rooms' | 'isRoomPending'>) =>
  roomType !== null && !rooms.length && !isRoomPending;

function roomOf(lesson: Lesson) {
  if (lesson.isRoomPending) return 'À confirmer';
  if (awaitsRoom(lesson)) return 'À choisir';
  return lesson.rooms.map(({ name }) => name).join(', ') || undefined;
}

/** A lesson as the parts of Aether show it, without its day */
export function showLesson(
  lesson: Lesson,
  owner: OwnerKind,
  moments: ReturnType<typeof momentsOf>,
) {
  const change = changeOf(lesson, owner);
  return {
    id: lesson.id,
    ...headingOf(lesson, owner),
    code: lesson.subject.shortName,
    color: lesson.subject.colour,
    from: lesson.startMinute / 60,
    to: lesson.endMinute / 60,
    room: owner === 'room' ? undefined : roomOf(lesson),
    change: change?.kind,
    changeText: change?.text,
    note: lesson.note ?? undefined,
    moment: moments.get(lesson.id),
  };
}

type UsualHour = Pick<
  Schedule['slots'][number],
  'weekday' | 'startMinute' | 'endMinute'
>;

const slotsOf = <Slot extends UsualHour>(slots: Slot[], weekday: number) =>
  slots
    .filter((slot) => slot.weekday === weekday)
    .sort((one, other) => one.startMinute - other.startMinute);

export const toHours = (slot: { startMinute: number; endMinute: number }) => ({
  from: slot.startMinute / 60,
  to: slot.endMinute / 60,
});

/** The hours of the longest day: those that are written on the left */
export function longestDay<Slot extends UsualHour>(slots: Slot[]) {
  const days = DAY_NAMES.map((_name, index) => slotsOf(slots, index + 1));
  return days.reduce((longest, day) =>
    day.length > longest.length ? day : longest,
  );
}

/** Monday to Friday, or the days when the school is open, and those that have a lesson */
export function daysOf(schedule: Schedule, monday: string) {
  const known = new Set(schedule.slots.map(({ weekday }) => weekday));
  if (!known.size) WORKING_DAYS.forEach((weekday) => known.add(weekday));
  for (const { date } of schedule.lessons)
    if (mondayOf(date) === monday) known.add(weekdayOf(date));
  return [...known]
    .sort((one, other) => one - other)
    .map((weekday) => addDays(monday, weekday - 1));
}

export const closureOn = (closures: Closure[], day: string) =>
  closures.find(({ startsOn, endsOn }) => startsOn <= day && day <= endsOn);

/** The first moment of the afternoon, for a half day without lesson */
const AFTERNOON = 11.5 * 60;

/** Below, an end of day is only a shorter one */
const SHORTEST_CLOSURE = 110;

/**
 * Holidays, and the half days when nobody has a lesson, such as a Wednesday afternoon. A day
 * where a lesson still takes place is never covered.
 */
export function closedTimes(
  schedule: Schedule,
  days: string[],
): ScheduleClosure[] {
  const longest = longestDay(schedule.slots);
  if (!longest.length) return [];
  const [first, last] = [
    longest[0].startMinute,
    Math.max(...longest.map(({ endMinute }) => endMinute)),
  ];
  return days.flatMap((date, day): ScheduleClosure[] => {
    const lessons = schedule.lessons.filter((one) => one.date === date);
    const cover = (startMinute: number, label: string) =>
      lessons.some(({ endMinute }) => endMinute > startMinute)
        ? []
        : [{ day, ...toHours({ startMinute, endMinute: last }), label }];
    const closure = closureOn(schedule.closures, date);
    if (closure) return cover(first, closure.name);
    const own = slotsOf(schedule.slots, weekdayOf(date));
    if (!own.length) return cover(first, 'Pas de cours');
    const end = Math.max(...own.map(({ endMinute }) => endMinute));
    if (last - end < SHORTEST_CLOSURE) return [];
    return cover(
      end,
      end >= AFTERNOON
        ? `Pas de cours le ${dayName(date).toLowerCase()} après-midi`
        : 'Pas de cours',
    );
  });
}

/** What is left between two hours, such as a recess */
export const listBreaks = (hours: ScheduleSlot[]) =>
  hours
    .slice(1)
    .map(({ from }, index) => ({ from: hours[index].to, to: from }))
    .filter(({ from, to }) => to > from);

/** Everything that the week of Aether asks for */
export function showWeek(
  schedule: Schedule,
  owner: OwnerKind,
  monday: string,
  now: Moment | null,
) {
  const dates = daysOf(schedule, monday);
  const longest = longestDay(schedule.slots);
  const moments = now ? momentsOf(schedule.lessons, now) : new Map();
  const today = now ? dates.indexOf(now.day) : -1;
  const slots: ScheduleSlot[] = longest.length
    ? longest.map(toHours)
    : [{ from: 8, to: 18 }];
  return {
    days: dates.map((date) => ({
      label: dayName(date),
      date: formatShortDay(date),
    })),
    today: today < 0 ? undefined : today,
    slots,
    breaks: listBreaks(slots),
    closed: closedTimes(schedule, dates),
    lessons: schedule.lessons
      .filter(({ date }) => dates.includes(date))
      .map((lesson): ScheduleLesson => ({
        ...showLesson(lesson, owner, moments),
        day: dates.indexOf(lesson.date),
      })),
  };
}

export interface Pause {
  from: number;
  to: number;
  isMeal: boolean;
}

export type DayLine =
  | { kind: 'lesson'; lesson: Omit<ScheduleLesson, 'day'> }
  | { kind: 'pause'; pause: Pause };

/** In minutes: below, it is only the way from one room to another, or a break */
const SHORTEST_PAUSE = 40;
const MEAL = { from: 11 * 60, to: 14 * 60 };

/** Nobody eats until a detention of the evening */
const LATEST_BACK = 16 * 60;

export interface Booked {
  date: string;
  startMinute: number;
  endMinute: number;
  shown: Omit<ScheduleLesson, 'day'>;
}

/**
 * The lessons of a day, one under the other, with the long pauses between them. A room also has its
 * bookings.
 */
export function listDay(
  lessons: Lesson[],
  owner: OwnerKind,
  day: string,
  now: Moment,
  booked: Booked[] = [],
): DayLine[] {
  const moments = momentsOf(lessons, now);
  const own: Booked[] = [
    ...lessons.map((one) => ({
      ...one,
      shown: showLesson(one, owner, moments),
    })),
    ...booked,
  ]
    .filter(({ date }) => date === day)
    .sort((one, other) => one.startMinute - other.startMinute);
  let end = own[0]?.startMinute ?? 0;
  return own.flatMap((lesson): DayLine[] => {
    const start = end;
    end = Math.max(end, lesson.endMinute);
    const line: DayLine = { kind: 'lesson', lesson: lesson.shown };
    if (lesson.startMinute - start < SHORTEST_PAUSE) return [line];
    const isMeal =
      start >= MEAL.from &&
      start < MEAL.to &&
      lesson.startMinute <= LATEST_BACK;
    const pause = {
      from: start / 60,
      to: lesson.startMinute / 60,
      isMeal,
    };
    return [{ kind: 'pause', pause }, line];
  });
}

/** "de 8 h 55 à 16 h", without the cancelled lessons */
export function describeHours(lessons: Lesson[], day: string) {
  const held = lessons.filter((one) => one.date === day && !isOut(one));
  if (!held.length) return '';
  const start = Math.min(...held.map(({ startMinute }) => startMinute));
  const end = Math.max(...held.map(({ endMinute }) => endMinute));
  return `de ${writeMinute(start)} à ${writeMinute(end)}`;
}

/** The first lesson after a day, that takes place */
export const lessonAfter = ({ lessons, next }: Schedule, day: string) =>
  lessons.find((one) => one.date > day && !isOut(one)) ?? next;

/** "Jeudi 11 mars", then its three parts for a small calendar */
function describeDate(day: string) {
  const [date, month] = formatShortDay(day).split(/\s/);
  return {
    day: fullDay(day),
    weekday: dayName(day).slice(0, 3),
    date,
    month,
  };
}

/** What changes from now on, in its order */
export function listChanges(
  lessons: Lesson[],
  owner: OwnerKind,
  now: Moment,
  ownerId?: string,
) {
  return lessons
    .filter(
      ({ date, endMinute }) =>
        date > now.day || (date === now.day && endMinute > now.minute),
    )
    .flatMap((lesson) => {
      const changes = changesOf(lesson, owner, ownerId);
      if (!changes.length) return [];
      return [
        {
          ...describeDate(lesson.date),
          id: lesson.id,
          heldOn: lesson.date,
          hour: writeMinute(lesson.startMinute),
          subject: headingOf(lesson, owner).subject,
          code: lesson.subject.shortName,
          color: lesson.subject.colour,
          changes: changes.map(({ kind, alone }) => ({ kind, text: alone })),
        },
      ];
    });
}
