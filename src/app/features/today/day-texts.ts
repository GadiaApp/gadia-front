import { ChoiceOption } from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { nameOf } from '@shared/person-name';
import { counted, formatHours, listed } from '@shared/texts';

import {
  addDays,
  awaitsRoom,
  changesOf,
  fullDay,
  Moment,
  momentOf,
  subjectOf,
  weekdayOf,
  writeMinute,
  writeMoment,
} from '../timetable/schedule';

export type Day = Response<'days.show'>;
export type DayLesson = Day['pending'][number];
export type TeacherAbsence = Day['absences'][number];
export type Outing = Day['outings'][number];
export type Closure = Day['closures'][number];
type Substitute = Response<'days.substitutes'>['teachers'][number];

type Offer = Response<'substitution_offers.day'>['offers'][number];

export interface Span {
  startsOn: string;
  startMinute: number;
  endsOn: string;
  endMinute: number;
}

const EVENING = 18 * 60;
const SATURDAY = 6;

/** In minutes */
const SOON = 60;

const lowered = (text: string) => text[0].toLowerCase() + text.slice(1);

/** In the evening, what is left to settle is about the next day of lessons */
export function dayToSettle({ day, minute }: Moment) {
  let next = minute >= EVENING ? addDays(day, 1) : day;
  while (weekdayOf(next) >= SATURDAY) next = addDays(next, 1);
  return next;
}

export const groupsOf = ({ groups }: Pick<DayLesson, 'groups'>) =>
  listed(groups.map(({ name }) => name));

export function roomsOf(
  lesson: Pick<DayLesson, 'rooms' | 'isRoomPending' | 'roomType'>,
) {
  if (lesson.rooms.length) return listed(lesson.rooms.map(({ name }) => name));
  if (lesson.isRoomPending) return 'salle à confirmer';
  return awaitsRoom(lesson) ? 'salle à choisir' : 'sans salle';
}

/** "Anglais, 2de B" */
export const titleOf = (
  lesson: Pick<DayLesson, 'groups' | 'subject' | 'title'>,
) => [subjectOf(lesson), groupsOf(lesson)].filter(Boolean).join(', ');

/** "Mardi 9 mars, 10 h à 10 h 55, B204" */
export const placeOf = (lesson: DayLesson) =>
  `${fullDay(lesson.date)}, ${writeMinute(lesson.startMinute)} à ${writeMinute(lesson.endMinute)}, ${roomsOf(lesson)}`;

export function urgencyOf(
  { date, startMinute, hasBegun }: DayLesson,
  { day, minute }: Moment,
) {
  if (date !== day) return undefined;
  const left = startMinute - minute;
  if (hasBegun || left <= 0) return 'Déjà commencé';
  return left <= SOON ? `Dans ${counted(left, 'minute')}` : undefined;
}

/** Everything that was decided about a lesson, as it is read after its name */
export function decisionOf(lesson: DayLesson, day: string) {
  if (lesson.isCancelled)
    return lesson.isOuting ? 'annulé, classe en sortie' : 'annulé';
  const decisions = changesOf(lesson, 'group').map(({ kind, text }) => {
    if (kind === 'moved' && lesson.date !== day)
      return `déplacé au ${lowered(fullDay(lesson.date))}, à ${writeMinute(lesson.startMinute)}`;
    if (kind === 'room')
      return lesson.rooms.length ? `salle ${roomsOf(lesson)}` : 'sans salle';
    return lowered(text);
  });
  return decisions.join(' ; ') || 'modifié';
}

export function bylineOf(lesson: DayLesson, now: Moment) {
  const { changedBy, changedAt, shownAt } = lesson;
  if (!changedBy || !changedAt) return '';
  const text = `Fait par ${nameOf(changedBy)} ${writeMoment(changedAt, now)}`;
  return shownAt
    ? `${text}. Les familles le verront ${writeMoment(shownAt, now)}.`
    : text;
}

/** Families would read the change once the lesson is over, or has begun */
export function tooLate(
  { date, startMinute }: Pick<DayLesson, 'date' | 'startMinute'>,
  shownAt: string | null,
) {
  if (!shownAt) return false;
  const { day, minute } = momentOf(new Date(shownAt));
  return day > date || (day === date && minute >= startMinute);
}

export const peopleOf = (lessons: Pick<DayLesson, 'pupilCount'>[]) => {
  const count = Math.max(0, ...lessons.map(({ pupilCount }) => pupilCount));
  return `${counted(count, 'élève')} et leurs responsables`;
};

/** A lesson that was still to settle, and that somebody has settled since */
export function findSettled(before: DayLesson[], settled: DayLesson[]) {
  const open = new Set(before.map(({ id }) => id));
  return settled.find(({ id, changedBy }) => open.has(id) && changedBy);
}

/**
 * The free teachers: those of these pupils first, then those of the subject. Nobody is chosen:
 * this belongs to the person.
 */
/** Who may still take the lesson. An hour before it, somebody has to decide. */
export function describeOffer(offer: Offer | undefined) {
  if (!offer) return '';
  const [waiting, declined] = [false, true].map((hasDeclined) =>
    offer.teachers.filter((one) => one.hasDeclined === hasDeclined),
  );
  const refusals = declined.length
    ? `. ${counted(declined.length, 'refus', 'refus')}`
    : '';
  if (!waiting.length) return 'Proposé, mais personne ne peut le prendre';
  const names = `Proposé à ${listed(waiting.map(nameOf))}`;
  return offer.isLate
    ? `${names}${refusals}. Toujours sans réponse : décidez maintenant`
    : `${names}${refusals}`;
}

/** With several teachers, the one who is away leaves the lesson */
export const absentOf = ({ teachers, absentTeacherIds }: DayLesson) =>
  absentTeacherIds.at(0) ?? teachers.at(0)?.id ?? null;

export function sortSubstitutes(teachers: Substitute[], lesson: DayLesson) {
  const describe = (one: Substitute, hint?: string): ChoiceOption => ({
    value: one.id,
    label: nameOf(one),
    hint,
    aside: one.dayMinutes
      ? `${formatHours(one.dayMinutes)} de cours`
      : 'Aucun cours',
  });
  const own = teachers.filter((one) => one.subjectsWithPupils.length);
  const others = teachers.filter((one) => !one.subjectsWithPupils.length);
  return [
    {
      label: 'Professeurs de la classe, libres',
      options: own.map((one) =>
        describe(
          one,
          `Enseigne à ces élèves : ${listed(one.subjectsWithPupils)}`,
        ),
      ),
    },
    {
      label: 'Professeurs de la matière, libres',
      options: others
        .filter((one) => one.teachesSubject)
        .map((one) =>
          describe(one, `Enseigne la matière : ${lesson.subject.name}`),
        ),
    },
    {
      label: 'Autres professeurs libres',
      options: others
        .filter((one) => !one.teachesSubject)
        .map((one) => describe(one)),
    },
  ].filter(({ options }) => options.length);
}

const readMoment = (text: string) => {
  const [, day, hours, minutes] =
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(text) ?? [];
  return day ? { day, minute: Number(hours) * 60 + Number(minutes) } : null;
};

/** For a field that asks for a day and an hour: "2027-03-09T08:00" */
export const writeField = (day: string, minute: number) =>
  `${day}T${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/** Null while a field is empty, or when the end comes first */
export function spanOf(start: string, end: string): Span | null {
  const [first, last] = [readMoment(start), readMoment(end)];
  if (!first || !last) return null;
  if (
    last.day < first.day ||
    (last.day === first.day && last.minute <= first.minute)
  )
    return null;
  return {
    startsOn: first.day,
    startMinute: first.minute,
    endsOn: last.day,
    endMinute: last.minute,
  };
}

const isIn = (span: Span, day: string, from: number, to: number) => {
  const start = span.startsOn === day ? span.startMinute : 0;
  const end = span.endsOn === day ? span.endMinute : 24 * 60;
  return span.startsOn <= day && day <= span.endsOn && from < end && to > start;
};

export const isDuring = (
  span: Span,
  one: { date: string; startMinute: number; endMinute: number },
) => isIn(span, one.date, one.startMinute, one.endMinute);

/** "Toute la journée", "de 8 h à 12 h", "jusqu’au mardi 9 mars à 12 h" */
export function describeSpan(span: Span, day: string) {
  const starts = span.startsOn === day && span.startMinute > 8 * 60;
  const from = starts ? `de ${writeMinute(span.startMinute)} ` : '';
  if (span.endsOn > day)
    return `${from ? `à partir ${from}` : ''}jusqu’au ${lowered(fullDay(span.endsOn))}, ${writeMinute(span.endMinute)}`;
  if (!starts && span.endMinute >= 17 * 60) return 'toute la journée';
  return starts
    ? `${from}à ${writeMinute(span.endMinute)}`
    : `jusqu’à ${writeMinute(span.endMinute)}`;
}

type Clash = Response<'days.check_extra'>['clashes'][number];

const CLASHES: Record<Clash, string> = {
  teacher_busy: 'Un professeur a déjà un cours à cette heure.',
  teacher_away: 'Un professeur n’est pas là à cette heure.',
  pupils_busy: 'Des élèves ont déjà un cours à cette heure.',
  pupils_away: 'Des élèves ne sont pas là à cette heure.',
  room_busy: 'La salle est déjà prise à cette heure.',
};

/** Why a lesson cannot take place, or nothing */
export const describeClashes = (clashes: Clash[]) =>
  clashes.map((code) => CLASHES[code]).join(' ');

/** What the API does: an exchange is undone as a whole */
export const BACK_TO_NORMAL =
  'Le cours reprend son heure, son professeur et sa salle de l’emploi du temps. S’il a été échangé, l’autre cours reprend aussi son heure.';
