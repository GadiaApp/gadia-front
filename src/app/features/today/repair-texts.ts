import { Response } from '@core/api-client';
import { counted } from '@shared/texts';

import { fullDay, writeMinute } from '../timetable/schedule';
import { titleOf } from './day-texts';

export type DayRepair = Response<'repairs.day'>['proposals'][number];
export type DayRepairMove = DayRepair['moves'][number];

const writeWhen = (day: string, startMinute: number) =>
  `${fullDay(day)}, ${writeMinute(startMinute)}`;

/** One lesson of a proposal: where it was, and where it would go */
export function describeRepairMove(
  { lesson, day, startMinute, roomIds }: DayRepairMove,
  rooms: Map<string, string>,
) {
  const own = lesson.rooms.map(({ id }) => id);
  const isSameRoom =
    own.length === roomIds.length && roomIds.every((id) => own.includes(id));
  const names = roomIds.map((id) => rooms.get(id) ?? 'autre salle').join(', ');
  const room = names ? `salle ${names}` : 'sans salle';
  return {
    id: lesson.id,
    name: titleOf(lesson),
    before: writeWhen(lesson.date, lesson.startMinute),
    after: [writeWhen(day, startMinute), ...(isSameRoom ? [] : [room])].join(
      ', ',
    ),
  };
}

/** The lessons that somebody asked for are not a trouble: the others are */
export function titleRepair(moves: DayRepairMove[], askedIds: string[]) {
  const asked = moves.filter(({ lesson }) => askedIds.includes(lesson.id));
  const others = moves.length - asked.length;
  const found = counted(
    asked.length,
    'cours trouve une autre heure',
    'cours trouvent une autre heure',
  );
  const moved = others
    ? counted(others, 'autre cours bouge', 'autres cours bougent')
    : 'aucun autre cours ne bouge';
  return `${found}, ${moved}`;
}
