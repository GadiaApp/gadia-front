import type { AbsenceFileState } from '@gadia/aether-ui/attendance';

import { Response } from '@core/api-client';
import { formatSpan } from '@shared/dates';
import { counted, listed } from '@shared/texts';

import { addDays, fullDay, writeMinute } from '../timetable/schedule';

export type FamilyBoard = Response<'family_attendance.index'>;
export type Child = FamilyBoard['children'][number];
export type FamilyAbsence = Child['absences'][number];
export type Statement = Child['statements'][number];
export type FamilyReason =
  Response<'family_attendance.reasons'>['reasons'][number];

export interface Period {
  startsOn: string;
  startMinute: number;
  endsOn: string;
  endMinute: number;
}

const DAY_MINUTES = 24 * 60;

/** Where the morning ends, for somebody who announces half a day */
export const NOON = 13 * 60;

/** Documents that the school can open */
export const DOCUMENTS = 'image/jpeg,image/png,image/webp,application/pdf';
export const MOST_BYTES = 10 * 1024 * 1024;

/** The reason that is not in the list: it is written in the next question */
export const OTHER = 'other';

const lowered = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** "Jeudi 4 mars, de 10 h 05 à 11 h 55" */
export const hoursOf = ({
  date,
  startMinute,
  endMinute,
}: Pick<FamilyAbsence, 'date' | 'startMinute' | 'endMinute'>) =>
  `${fullDay(date)}, de ${writeMinute(startMinute)} à ${writeMinute(endMinute)}`;

/** "Jeudi 4 mars, le matin", "Du 4 au 8 mars" */
export function writePeriod({
  startsOn,
  startMinute,
  endsOn,
  endMinute,
}: Period) {
  const isFromStart = startMinute === 0;
  const isToEnd = endMinute === DAY_MINUTES;
  if (startsOn !== endsOn) {
    const span = formatSpan(startsOn, endsOn);
    if (isFromStart && isToEnd)
      return span.charAt(0).toUpperCase() + span.slice(1);
    const from = isFromStart ? '' : ` à ${writeMinute(startMinute)}`;
    const to = isToEnd ? '' : ` à ${writeMinute(endMinute)}`;
    return `Du ${lowered(fullDay(startsOn))}${from} au ${lowered(fullDay(endsOn))}${to}`;
  }
  if (isFromStart && isToEnd) return `${fullDay(startsOn)}, toute la journée`;
  if (isFromStart && endMinute === NOON)
    return `${fullDay(startsOn)}, le matin`;
  if (startMinute === NOON && isToEnd)
    return `${fullDay(startsOn)}, l’après-midi`;
  if (isFromStart)
    return `${fullDay(startsOn)}, jusqu’à ${writeMinute(endMinute)}`;
  if (isToEnd)
    return `${fullDay(startsOn)}, à partir de ${writeMinute(startMinute)}`;
  return hoursOf({ date: startsOn, startMinute, endMinute });
}

/** The words of the school life, for a family */
const CHIPS = {
  none: 'to-justify',
  open: 'to-justify',
  justified: 'sent',
  asked: 'incomplete',
  accepted: 'accepted',
  refused: 'refused',
} as const satisfies Record<FamilyAbsence['state'], AbsenceFileState>;

export const chipOf = ({ state }: FamilyAbsence): AbsenceFileState =>
  CHIPS[state];

export const isWaiting = ({ state }: FamilyAbsence) =>
  state === 'none' || state === 'asked';

/** "Émile a manqué Français et Anglais." */
export function missedText(name: string, { missed }: FamilyAbsence) {
  const subjects = [...new Set(missed.map(({ subject }) => subject.name))];
  return subjects.length ? `${name} a manqué ${listed(subjects)}.` : '';
}

const covers = (
  { startsOn, startMinute, endsOn, endMinute }: Period,
  absence: FamilyAbsence,
) => {
  const isAfterStart =
    startsOn < absence.date ||
    (startsOn === absence.date && startMinute < absence.endMinute);
  const isBeforeEnd =
    endsOn > absence.date ||
    (endsOn === absence.date && endMinute > absence.startMinute);
  return isAfterStart && isBeforeEnd;
};

/** The last message that this person has written about an absence, never the one of another */
export const statementFor = (child: Child, absence: FamilyAbsence) =>
  [...child.statements]
    .sort((one, other) => other.sentAt.localeCompare(one.sentAt))
    .find((statement) => covers(statement, absence));

/** An announced day that a roll call has confirmed is only shown as an absence */
export const stillAnnounced = ({ announced, absences }: Child) =>
  announced.filter(
    (period) =>
      period.startsOn !== period.endsOn ||
      !absences.some((absence) => covers(period, absence)),
  );

/** What a row says under its date, without ever telling who else has written */
export function detailOf(
  { canJustify }: Child,
  { state, reason }: FamilyAbsence,
  isOwn: boolean,
) {
  if (state === 'accepted') return reason ? `Motif : ${reason}` : '';
  if (state === 'justified')
    return isOwn ? 'L’établissement va répondre.' : 'L’établissement l’étudie.';
  if (state === 'asked')
    return canJustify ? '' : 'L’établissement attend une précision.';
  if (state === 'refused') return '';
  return canJustify ? '' : 'Un responsable doit répondre à l’établissement.';
}

export const lateText = (minutes: number) =>
  `Retard de ${counted(minutes, 'minute')}. Rien à faire.`;

/** How long a coming absence lasts */
export type Length = 'day' | 'half' | 'hours' | 'days';

export interface Announced {
  length: Length;
  day: string;
  lastDay: string;
  half: 'morning' | 'afternoon';
  from: string;
  to: string;
}

const minuteOf = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** Null while something is missing, or when the end comes before the start */
export function periodOf(announced: Announced): Period | null {
  const { length, day, lastDay, half, from, to } = announced;
  if (!day) return null;
  const whole = {
    startsOn: day,
    startMinute: 0,
    endsOn: day,
    endMinute: DAY_MINUTES,
  };
  if (length === 'day') return whole;
  if (length === 'days')
    return lastDay > day ? { ...whole, endsOn: lastDay } : null;
  if (length === 'half')
    return half === 'morning'
      ? { ...whole, endMinute: NOON }
      : { ...whole, startMinute: NOON };
  if (!from || !to || to <= from) return null;
  return { ...whole, startMinute: minuteOf(from), endMinute: minuteOf(to) };
}

export const tomorrow = (day: string) => addDays(day, 1);

/** Said before sending: the server checks it again */
export function documentProblem({ size }: File) {
  return size > MOST_BYTES
    ? 'Ce fichier est trop lourd : 10 Mo au plus.'
    : undefined;
}
