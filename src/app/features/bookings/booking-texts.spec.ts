import { Booking, sortBookings, stateOf, whenOf } from './booking-texts';

const booking = (id: string, more: Partial<Booking> = {}): Booking => ({
  id,
  version: 1,
  kind: 'booking',
  state: 'accepted',
  title: 'Exposés',
  room: { id: 'r', name: 'B204' },
  equipment: null,
  author: { id: 't', firstName: 'Hélène', lastName: 'Faure' },
  startsOn: '2027-03-09',
  startMinute: 840,
  endsOn: '2027-03-09',
  endMinute: 900,
  isOwn: false,
  canDecide: false,
  canRemove: false,
  ...more,
});
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

describe('Bookings', () => {
  it('put first what waits for the person who reads', () => {
    const groups = sortBookings([
      booking('others'),
      booking('mine', { isOwn: true, state: 'asked' }),
      booking('closed', { isOwn: true, kind: 'closure' }),
      booking('to decide', { canDecide: true, isOwn: true, state: 'asked' }),
    ]);
    expect(
      groups.map(({ label, bookings }) => [
        label,
        bookings.map(({ id }) => id),
      ]),
    ).toEqual([
      ['À décider', ['to decide']],
      ['Mes demandes', ['mine']],
      ['Déjà réservé ou fermé', ['others', 'closed']],
    ]);
  });

  it('say the two days of a closure, and one for the others', () => {
    expect(plain(whenOf(booking('1')))).toBe('Mardi 9 mars, 14 h à 15 h');
    const works = { kind: 'closure' as const, endsOn: '2027-03-12' };
    expect(plain(whenOf(booking('1', works)))).toBe(
      'Mardi 9 mars, 14 h, au vendredi 12 mars, 15 h',
    );
    expect(stateOf(booking('1', works)).label).toBe('Fermée');
  });
});
