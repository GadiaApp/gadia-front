import { ItemPreview, ScheduleLesson } from '@gadia/aether-ui/timetable';

import { Detention, writeMinute } from './schedule';

/**
 * As the week and the day of a pupil show it. The reason is only in the notebook. The week has no
 * hour in its margin after the last lesson: the name then gives it.
 */
export const showDetention = (
  { id, startMinute, endMinute, room, task }: Detention,
  isInWeek: boolean,
): Omit<ScheduleLesson, 'day'> => ({
  id,
  from: startMinute / 60,
  to: endMinute / 60,
  subject: isInWeek ? `Retenue, ${writeMinute(startMinute)}` : 'Retenue',
  room: room?.name,
  detail: task ? `À faire : ${task}` : undefined,
  plain: true,
});

export const previewOfDetention = ({
  startMinute,
  endMinute,
  room,
  task,
}: Detention): ItemPreview => ({
  title: 'Retenue',
  lines: [
    {
      icon: 'clock',
      text: `${writeMinute(startMinute)} à ${writeMinute(endMinute)}`,
    },
    { icon: 'map-pin', text: room?.name ?? 'Salle pas encore choisie' },
    ...(task
      ? [{ icon: 'pencil-simple', text: `À faire : ${task}` } as const]
      : []),
  ],
  statuses: [],
});
