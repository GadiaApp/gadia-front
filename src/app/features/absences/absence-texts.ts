import type { AbsenceFileState } from '@gadia/aether-ui/attendance';

import { Response } from '@core/api-client';

import { formatClock, formatShortDay } from '@shared/dates';
import { listedName } from '@shared/person-name';

import { addDays, Moment, momentOf, writeMinute } from '../timetable/schedule';

export type DayBoard = Response<'attendance.day'>;
export type DayAbsence = DayBoard['absences'][number];
export type Handling = NonNullable<DayAbsence['handling']>;
export type History = Response<'attendance.pupil'>;
export type Reason = Response<'absence_reasons.index'>['reasons'][number];

/** What the day and the year of a pupil both tell about an absence */
export type Absence = Pick<
  DayAbsence,
  | 'id'
  | 'date'
  | 'startMinute'
  | 'endMinute'
  | 'isOver'
  | 'isJustified'
  | 'handling'
>;

/** Said about several absences: each one keeps what it has */
export const NO_CHANGE = 'unchanged';
type Kept<Value> = Value | typeof NO_CHANGE;

/** What the drawer shows. An empty reason removes it, and no comment at all leaves it. */
export interface Choice {
  reasonId: string;
  familyState: Kept<Handling['familyState']>;
  schoolState: Kept<Handling['schoolState']>;
  comment: string | null;

  /** Question to the family, or why the school refuses */
  familyMessage: string;
}

export type Decision = Partial<
  Pick<
    Handling,
    'reasonId' | 'familyState' | 'schoolState' | 'comment' | 'familyMessage'
  >
>;

export const writeHours = (startMinute: number, endMinute: number) =>
  `De ${writeMinute(startMinute)} à ${writeMinute(endMinute)}`;

/** An absence goes on until a roll call says that the pupil is back, or until the evening */
export function spanOf(
  { date, startMinute, endMinute, isOver }: Absence,
  { day }: Moment,
) {
  return isOver || date !== day
    ? writeHours(startMinute, endMinute)
    : `Depuis ${writeMinute(startMinute)}`;
}

/** The decision of the school counts more than what the family has said */
export function stateOf({
  familyState,
  schoolState,
}: Handling): AbsenceFileState {
  if (schoolState !== 'open') return schoolState;
  if (familyState === 'asked') return 'incomplete';
  return familyState === 'justified' ? 'justified' : 'to-justify';
}

export const isToHandle = ({ handling }: Pick<Absence, 'handling'>) =>
  handling !== null && (handling.schoolState === 'open' || handling.isToReview);

/** Nobody has said anything about it, and nobody was told */
export const isToWarn = ({ handling }: Pick<Absence, 'handling'>) =>
  handling !== null &&
  handling.schoolState === 'open' &&
  handling.familyState === 'none' &&
  handling.warnedAt === null;

/** What the family knows or has said, in a few words */
export function familyText(
  { handling }: Pick<Absence, 'handling'>,
  { day }: Moment,
) {
  if (!handling) return '';
  if (handling.familyState === 'justified') return 'A répondu';
  if (handling.familyState === 'asked') return 'Doit répondre';
  if (handling.warnedAt === null)
    return handling.schoolState === 'open' ? 'À prévenir' : '';
  const warned = new Date(handling.warnedAt);
  return momentOf(warned).day === day
    ? `Prévenue à ${formatClock(handling.warnedAt)}`
    : `Prévenue le ${formatShortDay(momentOf(warned).day)}`;
}

/**
 * Asking the family for something leaves the absence open, whatever was chosen before. The API
 * takes the message away from a decision that comes without it.
 */
export function decisionChanges({
  reasonId,
  familyState,
  schoolState: chosen,
  comment,
  familyMessage,
}: Choice): Decision {
  const isAsked = familyState === 'asked';
  const schoolState = isAsked ? 'open' : chosen;
  return {
    ...((isAsked || schoolState === 'refused') && {
      familyMessage: familyMessage.trim() || null,
    }),
    ...(reasonId !== NO_CHANGE && { reasonId: reasonId || null }),
    ...(familyState !== NO_CHANGE && { familyState }),
    ...(schoolState !== NO_CHANGE && { schoolState }),
    ...(comment !== null && { comment: comment.trim() || null }),
  };
}

export const classOf = ({ className }: { className: string | null }) =>
  className ?? 'Sans classe';

interface Pupil {
  id: string;
  firstName: string;
  lastName: string;
  className: string | null;
}

interface Week<Away, Late> {
  from: string;
  absences: Away[];
  lates: Late[];
}

const USUAL_DAYS = 5;

/** The pupils who were away or late, with a cell for each day of the week */
export function weekOf<
  Away extends { pupil: Pupil; date: string },
  Late extends { pupil: Pupil; lesson: { date: string } },
>({ from, absences, lates }: Week<Away, Late>) {
  const saturday = addDays(from, USUAL_DAYS);
  const hasSaturday =
    absences.some(({ date }) => date === saturday) ||
    lates.some(({ lesson }) => lesson.date === saturday);
  const days = Array.from(
    { length: USUAL_DAYS + (hasSaturday ? 1 : 0) },
    (_, index) => addDays(from, index),
  );
  const pupils = new Map(
    [...absences, ...lates].map(({ pupil }) => [pupil.id, pupil]),
  );
  const rows = [...pupils.values()]
    .sort((one, other) =>
      listedName(one).localeCompare(listedName(other), 'fr'),
    )
    .map((pupil) => ({
      id: pupil.id,
      pupil,
      days: days.map((day) => ({
        day,
        absences: absences.filter(
          (one) => one.pupil.id === pupil.id && one.date === day,
        ),
        lates: lates.filter(
          (one) => one.pupil.id === pupil.id && one.lesson.date === day,
        ),
      })),
    }));
  return { days, rows };
}

interface Uncalled {
  lesson: { groups: { name: string }[] };
}

export const uncalledClasses = (uncalled: Uncalled[]) =>
  [
    ...new Set(
      uncalled.flatMap(({ lesson }) => lesson.groups.map(({ name }) => name)),
    ),
  ].sort((one, other) => one.localeCompare(other, 'fr', { numeric: true }));
