import { nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { Api } from './api.types';
import { Response } from './api-client';

export type RollCall = Response<'roll_calls.show'>;
export type Outcome = Response<'roll_calls.finish'>;
export type Pupil = RollCall['pupils'][number];
export type Author = NonNullable<
  NonNullable<RollCall['rollCall']>['finishedBy']
>;
type Attendance = NonNullable<Pupil['attendance']>;

/** What the person has chosen for a pupil. A delay being typed has no minutes yet. */
export interface Noted {
  state: Attendance['state'];
  lateMinutes: number | null;
  exit: Attendance['exit'];
}

export interface PupilEntry extends Noted {
  pupilId: string;

  /** Version of the note that the person has seen, or 0 */
  seen: number;
}

/** What is sent at the end of a roll call, or of a correction */
export interface Sending extends Omit<
  Api['roll_calls.finish']['body'],
  'pupils'
> {
  pupils: PupilEntry[];
}

export const PRESENT: Noted = {
  state: 'present',
  lateMinutes: null,
  exit: null,
};

/** A list kept on the device by an older version says nothing about exemptions */
const isExcused = ({ exemption }: Pick<Pupil, 'exemption'>) =>
  exemption?.mustAttend === false;

/**
 * Before the roll call, somebody exempted who does not have to come is not expected, and what was
 * announced is already ticked. The person can still change it.
 */
export const knownOf = ({
  attendance,
  exemption,
  expected,
}: Pick<Pupil, 'attendance' | 'exemption' | 'expected'>): Noted =>
  attendance
    ? {
        state: attendance.state,
        lateMinutes: attendance.lateMinutes,
        exit: attendance.exit,
      }
    : isExcused({ exemption })
      ? { ...PRESENT, state: 'exempted' }
      : (expected ?? PRESENT);

export const isSame = (one: Noted, other: Noted) =>
  one.state === other.state &&
  one.lateMinutes === other.lateMinutes &&
  one.exit?.to === other.exit?.to &&
  one.exit?.minute === other.exit?.minute &&
  one.exit?.returnMinute === other.exit?.returnMinute;

export const versionOf = ({ attendance }: Pupil) => attendance?.version ?? 0;

/** What the server will write for this pupil. A note that the person has not seen stays. */
function receive(
  pupil: Pupil,
  { pupilId: _pupil, seen, ...noted }: PupilEntry,
) {
  if (versionOf(pupil) !== seen) return pupil;
  const isKnown = pupil.attendance && isSame(noted, knownOf(pupil));
  const attendance: Attendance = {
    ...noted,
    version: isKnown ? seen : seen + 1,
    isFromSchool: isKnown ? pupil.attendance!.isFromSchool : false,
  };
  return { ...pupil, attendance };
}

/**
 * The roll call as it will be once the server has received this list. A correction made before
 * can then follow it, with the right versions. "untouched" are the pupils whom the server left
 * as they were.
 */
export function receiveHere(
  content: RollCall,
  { deviceTime, pupils }: Sending,
  author: Author,
  untouched: string[] = [],
): RollCall {
  const entries = new Map(pupils.map((entry) => [entry.pupilId, entry]));
  return {
    ...content,
    rollCall: {
      isFinished: true,
      finishedAt: content.rollCall?.finishedAt ?? deviceTime,
      finishedBy: content.rollCall?.finishedBy ?? author,
      updatedAt: deviceTime,
    },
    pupils: content.pupils.map((pupil) => {
      const entry = entries.get(pupil.id);
      const isWritten = entry && !untouched.includes(pupil.id);
      return isWritten ? receive(pupil, entry) : pupil;
    }),
  };
}

/**
 * What became of a sending, when a colleague has written meanwhile. The names can be gone from
 * this device.
 */
export function describeOutcome({ kept, ignored }: Outcome, pupils: Pupil[]) {
  const namesOf = (ids: string[]) => {
    const found = pupils.filter(({ id }) => ids.includes(id));
    if (found.length === ids.length) return listed(found.map(nameOf));
    return counted(ids.length, 'élève');
  };
  const [keptNames, ignoredNames] = [namesOf(kept), namesOf(ignored)];
  return [
    keptNames &&
      `Quelqu’un d’autre a noté ${keptNames} pendant votre appel. Sa note est gardée : corrigez-la si besoin.`,
    ignoredNames && `${ignoredNames} : pas dans ce cours. Rien n’est noté.`,
  ]
    .filter(Boolean)
    .join(' ');
}
