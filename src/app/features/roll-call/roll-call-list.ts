import type { AttendanceStatus } from '@gadia/aether-ui/attendance';

import { Response } from '@core/api-client';
import {
  isSame,
  knownOf,
  Noted,
  PRESENT,
  Pupil,
  PupilEntry,
  RollCall,
  versionOf,
} from '@core/roll-call-content';
import { KeptNote } from '@core/kept-roll-calls';
import { formatShortDay } from '@shared/dates';
import { nameOf } from '@shared/person-name';
import { counted, listed, ofName } from '@shared/texts';

import { Moment, writeMinute } from '../timetable/schedule';

export type LessonToCall = Response<'roll_calls.today'>['lessons'][number];
type Lesson = Pick<
  RollCall['lesson'],
  'subject' | 'groups' | 'rooms' | 'startMinute' | 'replacedTeachers'
>;
type Hours = Pick<RollCall['lesson'], 'startMinute' | 'endMinute'>;
export type Exit = NonNullable<Noted['exit']>;
export type ExitPlace = Exit['to'];

/** By pupil: only what differs from what the server knows, or from "present" */
export type Draft = ReadonlyMap<string, Noted>;

export const EXIT_PLACES: Record<ExitPlace, string> = {
  school_life: 'Vie scolaire',
  infirmary: 'Infirmerie',
  excluded: 'Exclu du cours',
};

const STATUSES = {
  present: 'present',
  absent: 'absent',
  late: 'late',
  exempted: 'exempt',
} as const satisfies Record<Noted['state'], AttendanceStatus>;

export const statusOf = ({ state }: Noted): AttendanceStatus => STATUSES[state];

export const notedOf = (pupil: Pupil, draft: Draft): Noted =>
  draft.get(pupil.id) ?? knownOf(pupil);

/** What was chosen here, with the version of the note that it is based on */
export const notesIn = ({ pupils }: RollCall, draft: Draft): KeptNote[] =>
  pupils
    .filter(({ id }) => draft.has(id))
    .map((pupil) => ({
      pupilId: pupil.id,
      noted: draft.get(pupil.id)!,
      seen: versionOf(pupil),
    }));

/** The server never replaces a note from a version that cannot exist */
export const neverSeen = (content: RollCall, ids: string[]): RollCall => ({
  ...content,
  pupils: content.pupils.map((pupil) =>
    pupil.attendance && ids.includes(pupil.id)
      ? { ...pupil, attendance: { ...pupil.attendance, version: 0 } }
      : pupil,
  ),
});

/** Coming back to what the server knows leaves nothing to save */
export function noteDown(draft: Draft, pupil: Pupil, noted: Noted): Draft {
  const next = new Map(draft);
  if (isSame(noted, knownOf(pupil))) next.delete(pupil.id);
  else next.set(pupil.id, noted);
  return next;
}

/** A minute of the lesson: a clock can be a little wrong, and a lesson can go on */
export const withinLesson = (
  { startMinute, endMinute }: Hours,
  minute: number,
) => Math.min(Math.max(minute, startMinute), endMinute);

const longest = ({ startMinute, endMinute }: Hours) => endMinute - startMinute;

/** Somebody late has just arrived, and has missed one minute at least */
export function lateNow(lesson: Hours, minute: number): Noted {
  const missed = withinLesson(lesson, minute) - lesson.startMinute;
  return { state: 'late', lateMinutes: Math.max(1, missed), exit: null };
}

export function describeExit({ to, minute, returnMinute }: Exit) {
  const place = EXIT_PLACES[to];
  return returnMinute === null
    ? `${place} depuis ${writeMinute(minute)}`
    : `${place}, de ${writeMinute(minute)} à ${writeMinute(returnMinute)}`;
}

/** Why a pupil may be away. A teacher never reads what the family has written. */
export function doubtOf({
  absentSince,
  isAnnounced,
  arrivesAt,
  leavesAt,
}: Pupil) {
  if (arrivesAt) return `Arrivée prévue à ${writeMinute(arrivesAt)}`;
  if (leavesAt) return `Départ prévu à ${writeMinute(leavesAt)}`;
  if (isAnnounced) return 'Absence annoncée';
  return absentSince === null
    ? undefined
    : `Manquait au cours de ${writeMinute(absentSince)}`;
}

/** What to know of a pupil before calling them, as short as possible */
export function hintOf(pupil: Pupil, isFinished: boolean) {
  const { attendance, joinedOn } = pupil;
  if (isFinished && !attendance) return 'Pas encore dans l’appel';
  if (!isFinished && attendance?.isFromSchool) {
    return attendance.state === 'late'
      ? 'Retard noté par la vie scolaire'
      : 'Noté par la vie scolaire';
  }
  const doubt = doubtOf(pupil);
  if (doubt) return doubt;
  if (pupil.exemption && !isFinished)
    return pupil.exemption.mustAttend
      ? 'Dispense : vient quand même en cours'
      : 'Dispense notée par la vie scolaire';
  return joinedOn
    ? `Dans la classe depuis le ${formatShortDay(joinedOn)}`
    : undefined;
}

const isToCheck = (pupil: Pupil, isFinished: boolean): boolean =>
  isFinished
    ? !pupil.attendance
    : doubtOf(pupil) !== undefined || pupil.attendance?.isFromSchool === true;

export interface Section {
  heading: string;
  pupils: Pupil[];
}

/**
 * The pupils to look at first, then the others, both by name. The order never changes while the
 * roll call is being done: a pupil must not move under the finger.
 */
export function arrange({ rollCall, pupils }: RollCall) {
  const isFinished = rollCall?.isFinished ?? false;
  const mine = pupils.filter(({ isRelative }) => !isRelative);
  const isNoted = (pupil: Pupil) =>
    isFinished && !isSame(knownOf(pupil), PRESENT);
  const check = mine.filter((pupil) => isToCheck(pupil, isFinished));
  const noted = mine.filter(
    (pupil) => isNoted(pupil) && !check.includes(pupil),
  );
  const others = mine.filter(
    (pupil) => !check.includes(pupil) && !noted.includes(pupil),
  );
  const sections: Section[] = [
    { heading: 'À vérifier d’abord', pupils: check },
    { heading: 'Ce qui est noté', pupils: noted },
    { heading: 'Les autres élèves', pupils: others },
  ].filter((section) => section.pupils.length > 0);
  return { sections, relatives: pupils.filter(({ isRelative }) => isRelative) };
}

/** Pupils who missed the lesson before or whose absence is announced, and whom the person leaves present */
export const doubtful = ({ rollCall, pupils }: RollCall, draft: Draft) =>
  rollCall?.isFinished
    ? []
    : pupils.filter(
        (pupil) =>
          !pupil.isRelative &&
          doubtOf(pupil) !== undefined &&
          notedOf(pupil, draft).state === 'present',
      );

export interface Counts {
  present: number;
  absent: number;
  late: number;
  exempted: number;
  out: number;
  unknown: number;
}

/** "present" counts those who are in the room, the late ones included */
export function countPupils(
  { rollCall, pupils }: RollCall,
  draft: Draft,
): Counts {
  const counts = {
    present: 0,
    absent: 0,
    late: 0,
    exempted: 0,
    out: 0,
    unknown: 0,
  };
  for (const pupil of pupils) {
    const isUnknown = !pupil.attendance && !draft.has(pupil.id);
    if (isUnknown && (pupil.isRelative || rollCall?.isFinished)) {
      counts.unknown++;
      continue;
    }
    const { state, exit } = notedOf(pupil, draft);
    if (state === 'late') counts.late++;
    if (state === 'absent') counts.absent++;
    else if (state === 'exempted') counts.exempted++;
    else if (exit && exit.returnMinute === null) counts.out++;
    else counts.present++;
  }
  return counts;
}

/** "2 absents, 1 retard" */
export function summarize({
  absent,
  late,
  exempted = 0,
  out = 0,
}: Pick<Counts, 'absent' | 'late'> & Partial<Counts>) {
  const parts = [
    absent && counted(absent, 'absent'),
    late && counted(late, 'retard'),
    exempted && counted(exempted, 'dispensé'),
    out && counted(out, 'sorti'),
  ].filter(Boolean);
  return parts.join(', ') || 'Aucun absent, aucun retard';
}

/**
 * The first time, everybody is sent. A correction only sends what changes, so that what
 * somebody else has noted is never touched by a list that is getting old.
 */
export function entriesOf(
  { rollCall, pupils }: RollCall,
  draft: Draft,
): PupilEntry[] {
  return pupils
    .filter(
      (pupil) =>
        !pupil.isRelative &&
        (!rollCall?.isFinished || !pupil.attendance || draft.has(pupil.id)),
    )
    .map((pupil) => ({
      pupilId: pupil.id,
      ...notedOf(pupil, draft),
      seen: pupil.attendance?.version ?? 0,
    }));
}

/** A list read before the lesson opens at its hour, even without the server */
export const openAt = (
  content: RollCall,
  { day, minute }: Moment,
): RollCall => {
  const { date, isCancelled, startMinute } = content.lesson;
  const canWrite = !isCancelled && date === day && minute >= startMinute;
  return { ...content, canWrite };
};

/** What is wrong in the delays, or nothing */
export function checkDelays({ lesson, pupils }: RollCall, draft: Draft) {
  const most = longest(lesson);
  const wrong = pupils.find((pupil) => {
    const { state, lateMinutes } = notedOf(pupil, draft);
    return (
      state === 'late' &&
      !(
        Number.isInteger(lateMinutes) &&
        lateMinutes! >= 1 &&
        lateMinutes! <= most
      )
    );
  });
  return wrong
    ? `Le retard ${ofName(nameOf(wrong))} doit durer de 1 à ${most} minutes.`
    : '';
}

export const groupsOf = ({ groups }: Pick<Lesson, 'groups'>) =>
  listed(groups.map(({ name }) => name));

/** "Histoire-géographie, 10 h 05, B204" */
export const describeLesson = ({ subject, startMinute, rooms }: Lesson) =>
  [
    subject.name,
    writeMinute(startMinute),
    listed(rooms.map(({ name }) => name)),
  ]
    .filter(Boolean)
    .join(', ');

export const isOver = ({ endMinute }: Hours, minute: number) =>
  minute >= endMinute;

/** The lesson being given, or the next one */
export function lessonsAround(
  { day, lessons }: Response<'roll_calls.today'>,
  now: Moment,
) {
  const sorted = [...lessons].sort(
    (one, other) => one.startMinute - other.startMinute,
  );
  const isToday = day === now.day;
  const isGoingOn = ({ startMinute, endMinute }: LessonToCall) =>
    isToday && startMinute <= now.minute && now.minute < endMinute;
  return {
    current: sorted.filter(isGoingOn).find((one) => !one.isCancelled),
    cancelled: sorted.filter(isGoingOn).find((one) => one.isCancelled),
    next: sorted.find(
      (one) => !one.isCancelled && isToday && one.startMinute > now.minute,
    ),
    done: sorted.filter((one) => one.rollCall?.isFinished),
    missing: sorted.filter(
      (one) =>
        !one.isCancelled &&
        !one.rollCall?.isFinished &&
        isToday &&
        one.endMinute <= now.minute,
    ),
  };
}
