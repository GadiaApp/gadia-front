import {
  ItemPreview,
  OverviewCourse,
  ScheduleLesson,
} from '@gadia/aether-ui/timetable';

import { fullDay, Schedule, weekdayOf, writeMinute } from './schedule';

export type RoomBooking = Schedule['bookings'][number];

/** The part of a booking that is on one day */
export interface BookedTime {
  id: string;
  date: string;
  startMinute: number;
  endMinute: number;
  booking: RoomBooking;
}

const KINDS = {
  booking: { label: 'Salle réservée', short: 'RÉS.', icon: 'calendar-check' },
  closure: { label: 'Salle fermée', short: 'FER.', icon: 'lock-simple' },
} as const;

/** The hours that a room is kept, day by day. A day in the middle is kept while the school is open. */
export function listBookedTimes(
  { bookings, slots }: Pick<Schedule, 'bookings' | 'slots'>,
  days: string[],
): BookedTime[] {
  return days.flatMap((date) => {
    const own = slots.filter(({ weekday }) => weekday === weekdayOf(date));
    if (!own.length) return [];
    const opening = Math.min(...own.map(({ startMinute }) => startMinute));
    const closing = Math.max(...own.map(({ endMinute }) => endMinute));
    return bookings
      .filter(({ startsOn, endsOn }) => startsOn <= date && date <= endsOn)
      .map((booking) => ({
        id: `${booking.id} ${date}`,
        date,
        startMinute: booking.startsOn === date ? booking.startMinute : opening,
        endMinute: booking.endsOn === date ? booking.endMinute : closing,
        booking,
      }))
      .filter(({ startMinute, endMinute }) => startMinute < endMinute);
  });
}

/** As the week and the day of a room show it */
export const showBooking = ({
  id,
  startMinute,
  endMinute,
  booking: { kind, title },
}: BookedTime): Omit<ScheduleLesson, 'day'> => ({
  id,
  from: startMinute / 60,
  to: endMinute / 60,
  subject: title,
  detail: KINDS[kind].label,
  plain: true,
});

/** As the line of a room shows it, among the others */
export const bookedCourse = ({
  id,
  booking: { kind, title },
}: BookedTime): OverviewCourse => ({
  id,
  subject: title,
  code: KINDS[kind].short,
  room: KINDS[kind].label,
  plain: true,
});

export function previewOfBooking({
  startMinute,
  endMinute,
  booking,
}: BookedTime): ItemPreview {
  const { kind, title, room, startsOn, endsOn } = booking;
  const { label, icon } = KINDS[kind];
  const hours = `${writeMinute(startMinute)} à ${writeMinute(endMinute)}`;
  const isLong = startsOn !== endsOn;
  return {
    title,
    lines: [
      { icon: 'clock', text: hours },
      ...(isLong
        ? [
            {
              icon: 'calendar-blank',
              text: `Du ${fullDay(startsOn).toLowerCase()} au ${fullDay(endsOn).toLowerCase()}`,
            } as const,
          ]
        : []),
      { icon: 'map-pin', text: room.name },
    ],
    statuses: [{ label, icon }],
  };
}
