import type { AttendanceStatus } from '@gadia/aether-ui/attendance';

import { Api } from '@core/api.types';
import { Response } from '@core/api-client';
import { formatShortDay } from '@shared/dates';
import { nameOf } from '@shared/person-name';
import { counted, listed, ofName } from '@shared/texts';

import { Moment, writeMinute } from '../timetable/schedule';

export type RollCall = Response<'roll_calls.show'>;
export type Pupil = RollCall['pupils'][number];
export type LessonToCall = Response<'roll_calls.today'>['lessons'][number];
type Lesson = Pick<
  RollCall['lesson'],
  'subject' | 'groups' | 'rooms' | 'startMinute' | 'replacedTeachers'
>;
type Hours = Pick<RollCall['lesson'], 'startMinute' | 'endMinute'>;
type Entry = Api['roll_calls.finish']['body']['pupils'][number];
type Attendance = NonNullable<Pupil['attendance']>;
export type Exit = NonNullable<Attendance['exit']>;
export type ExitPlace = Exit['to'];

/** What the person has chosen for a pupil. A delay being typed has no minutes yet. */
export interface Noted {
  state: Attendance['state'];
  lateMinutes: number | null;
  exit: Exit | null;
}

/** By pupil: only what differs from what the server knows, or from "present" */
export type Draft = ReadonlyMap<string, Noted>;

export const PRESENT: Noted = {
  state: 'present',
  lateMinutes: null,
  exit: null,
};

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

export const knownOf = ({ attendance }: Pupil): Noted =>
  attendance
    ? {
        state: attendance.state,
        lateMinutes: attendance.lateMinutes,
        exit: attendance.exit,
      }
    : PRESENT;

export const notedOf = (pupil: Pupil, draft: Draft): Noted =>
  draft.get(pupil.id) ?? knownOf(pupil);

const isSame = (one: Noted, other: Noted) =>
  one.state === other.state &&
  one.lateMinutes === other.lateMinutes &&
  one.exit?.to === other.exit?.to &&
  one.exit?.minute === other.exit?.minute &&
  one.exit?.returnMinute === other.exit?.returnMinute;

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

/** What to know of a pupil before calling them, as short as possible */
export function hintOf(
  { attendance, absentSince, joinedOn }: Pupil,
  isFinished: boolean,
) {
  if (isFinished && !attendance) return 'Pas encore dans l’appel';
  if (!isFinished && attendance?.isFromSchool) {
    return attendance.state === 'late'
      ? 'Retard noté par la vie scolaire'
      : 'Noté par la vie scolaire';
  }
  if (absentSince !== null)
    return `Manquait au cours de ${writeMinute(absentSince)}`;
  return joinedOn
    ? `Dans la classe depuis le ${formatShortDay(joinedOn)}`
    : undefined;
}

const isToCheck = (
  { attendance, absentSince }: Pupil,
  isFinished: boolean,
): boolean =>
  isFinished
    ? !attendance
    : absentSince !== null || attendance?.isFromSchool === true;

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

/** Pupils who missed the lesson before, and whom the person leaves present */
export const doubtful = ({ rollCall, pupils }: RollCall, draft: Draft) =>
  rollCall?.isFinished
    ? []
    : pupils.filter(
        (pupil) =>
          !pupil.isRelative &&
          pupil.absentSince !== null &&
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
): Entry[] {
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

/** What became of a sending, when a colleague has written meanwhile */
export function describeOutcome(
  { kept, ignored }: Response<'roll_calls.finish'>,
  pupils: Pupil[],
) {
  const namesOf = (ids: string[]) =>
    listed(pupils.filter(({ id }) => ids.includes(id)).map(nameOf));
  const [keptNames, ignoredNames] = [namesOf(kept), namesOf(ignored)];
  return [
    keptNames &&
      `Quelqu’un d’autre a noté ${keptNames} pendant votre appel. Sa note est gardée : corrigez-la si besoin.`,
    ignoredNames && `${ignoredNames} : pas dans ce cours. Rien n’est noté.`,
  ]
    .filter(Boolean)
    .join(' ');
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
