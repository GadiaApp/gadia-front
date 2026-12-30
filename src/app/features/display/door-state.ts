import { DoorLesson, DoorState } from '@gadia/aether-ui/displays';

import { DisplayContent } from './display-client';
import { classroomOf, hourOf, substituteOf } from './display-texts';

type Door = NonNullable<DisplayContent['door']>;
type Lesson = Door['lessons'][number];

const isNow =
  (minute: number) =>
  ({ startMinute, endMinute }: Pick<Lesson, 'startMinute' | 'endMinute'>) =>
    startMinute <= minute && minute < endMinute;

/** Takes place in this room */
const isHere = ({ isCancelled, left }: Lesson) => !isCancelled && !left;

function noteOf({ isCancelled, isSubstituted, left }: Lesson) {
  if (isCancelled) return { change: 'cancelled' as const };
  if (left)
    return {
      change: left.movedOn ? ('moved' as const) : ('room' as const),
      room: left.rooms.join(', ') || undefined,
    };
  return isSubstituted ? { change: 'substitute' as const } : {};
}

const describe = (lesson: Lesson): DoorLesson => ({
  time: hourOf(lesson.startMinute),
  classroom: classroomOf(lesson.groups),
  subject: lesson.subject,
  ...noteOf(lesson),
});

/** A closure that lasts until another day ends after this one */
const DAY = 24 * 60;

/** What the door says now, then the rest of the day */
export function describeDoor(
  { lessons, taken }: Door,
  moment: DisplayContent['moment'],
  minute: number,
): { state: DoorState; next?: DoorLesson; rest: DoorLesson[] } {
  const ahead = lessons.filter(({ startMinute }) => startMinute > minute);
  const next = ahead.find(isHere);
  const rest = ahead.filter((one) => one !== next).map(describe);
  const shown = { next: next && describe(next), rest };
  const current = lessons.filter(isNow(minute));

  const lesson = current.find(isHere);
  if (lesson)
    return {
      ...shown,
      state: {
        kind: 'lesson',
        classroom: classroomOf(lesson.groups),
        subject: lesson.subject,
        code: lesson.subjectCode,
        color: lesson.colour,
        from: hourOf(lesson.startMinute),
        to: hourOf(lesson.endMinute),
        substitute: substituteOf(lesson),
      },
    };

  const gone = current.find(({ isCancelled, left }) => !isCancelled && left);
  if (gone?.left && !gone.left.movedOn && gone.left.rooms.length)
    return {
      ...shown,
      state: {
        kind: 'moved',
        lesson: `${classroomOf(gone.groups)}, ${gone.subject}, ${hourOf(gone.startMinute)}`,
        room: gone.left.rooms.join(', '),
      },
    };

  const kept = taken.find(isNow(minute));
  if (kept) {
    const until = kept.endMinute < DAY ? hourOf(kept.endMinute) : 'ce soir';
    return {
      ...shown,
      state:
        kept.kind === 'closure'
          ? { kind: 'closed', detail: `Jusqu’à ${until}` }
          : { kind: 'booked', until },
    };
  }

  const starts = [...(next ? [next] : []), ...taken]
    .map(({ startMinute }) => startMinute)
    .filter((start) => start > minute);
  if (starts.length)
    return {
      ...shown,
      state: { kind: 'free', until: hourOf(Math.min(...starts)) },
    };
  const isOver = moment?.kind === 'over' || moment?.kind === 'holidays';
  return { ...shown, state: isOver ? { kind: 'over' } : { kind: 'free' } };
}
