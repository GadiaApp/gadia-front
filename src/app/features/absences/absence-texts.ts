import type { AbsenceFileState } from '@gadia/aether-ui/attendance';

import { Response } from '@core/api-client';

import { listedName } from '@shared/person-name';

import { addDays, Moment, writeMinute } from '../timetable/schedule';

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
}

export type Decision = Partial<
  Pick<Handling, 'reasonId' | 'familyState' | 'schoolState' | 'comment'>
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

export function decisionChanges({
  reasonId,
  familyState,
  schoolState,
  comment,
}: Choice): Decision {
  return {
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
