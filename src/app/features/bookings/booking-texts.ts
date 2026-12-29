import { Response } from '@core/api-client';

import { fullDay, writeMinute } from '../timetable/schedule';

export type Booking = Response<'bookings.index'>['bookings'][number];

export const thingOf = ({ room, equipment }: Booking) =>
  room?.name ?? equipment?.name ?? '';

/** "Mardi 9 mars, 14 h à 15 h", or the two days of a closure */
export function whenOf(one: Booking) {
  const { startsOn, endsOn, startMinute, endMinute } = one;
  const [from, to] = [writeMinute(startMinute), writeMinute(endMinute)];
  return startsOn === endsOn
    ? `${fullDay(startsOn)}, ${from} à ${to}`
    : `${fullDay(startsOn)}, ${from}, au ${fullDay(endsOn).toLowerCase()}, ${to}`;
}

export const STATES = {
  asked: { label: 'En attente', tone: 'warning', icon: 'clock' },
  accepted: { label: 'Acceptée', tone: 'success', icon: 'check-circle' },
  refused: { label: 'Refusée', tone: 'neutral', icon: 'prohibit' },
} as const satisfies Record<Booking['state'], object>;

export const stateOf = ({ kind, state }: Booking) =>
  kind === 'closure'
    ? ({ label: 'Fermée', tone: 'neutral', icon: 'lock-simple' } as const)
    : STATES[state];

/** What waits for an answer comes first, then what is one's own, then the others */
export function sortBookings(bookings: Booking[]) {
  const groups = [
    {
      label: 'À décider',
      isIn: ({ canDecide }: Booking) => canDecide,
    },
    {
      label: 'Mes demandes',
      isIn: ({ canDecide, isOwn, kind }: Booking) =>
        !canDecide && isOwn && kind === 'booking',
    },
    {
      label: 'Déjà réservé ou fermé',
      isIn: ({ canDecide, isOwn, kind }: Booking) =>
        !canDecide && !(isOwn && kind === 'booking'),
    },
  ];
  return groups
    .map(({ label, isIn }) => ({ label, bookings: bookings.filter(isIn) }))
    .filter((group) => group.bookings.length > 0);
}
