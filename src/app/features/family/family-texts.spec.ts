import {
  Announced,
  Child,
  detailOf,
  FamilyAbsence,
  periodOf,
  statementFor,
  stillAnnounced,
  writePeriod,
} from './family-texts';

const DAY = '2027-03-04';
const NEXT = '2027-03-05';
const spaced = (text: string) => text.replaceAll('\u00a0', ' ');

const absenceOf = (values: Partial<FamilyAbsence> = {}): FamilyAbsence => ({
  id: 'one',
  date: DAY,
  startMinute: 605,
  endMinute: 715,
  isOver: true,
  state: 'none',
  reason: null,
  message: null,
  missed: [],
  ...values,
});

const announced = (values: Partial<Announced>): Announced => ({
  length: 'day',
  day: DAY,
  lastDay: '',
  half: 'morning',
  from: '',
  to: '',
  ...values,
});

const written = (values: Partial<Announced>) =>
  spaced(writePeriod(periodOf(announced(values))!));

describe('Texts for the families', () => {
  it('writes the period that was chosen', () => {
    expect(written({})).toBe('Jeudi 4 mars, toute la journée');
    expect(written({ length: 'half' })).toBe('Jeudi 4 mars, le matin');
    expect(written({ length: 'half', half: 'afternoon' })).toBe(
      'Jeudi 4 mars, l’après-midi',
    );
    expect(written({ length: 'hours', from: '09:05', to: '10:30' })).toBe(
      'Jeudi 4 mars, de 9 h 05 à 10 h 30',
    );
    expect(written({ length: 'days', lastDay: NEXT })).toBe('Du 4 au 5 mars');
  });

  it('refuses an end that is not after the start', () => {
    expect(periodOf(announced({ day: '' }))).toBeNull();
    expect(periodOf(announced({ length: 'days', lastDay: DAY }))).toBeNull();
    expect(
      periodOf(announced({ length: 'hours', from: '10:00', to: '10:00' })),
    ).toBeNull();
  });

  it('writes a period joined from several messages', () => {
    expect(
      spaced(
        writePeriod({
          startsOn: DAY,
          startMinute: 600,
          endsOn: NEXT,
          endMinute: 1440,
        }),
      ),
    ).toBe('Du jeudi 4 mars à 10 h au vendredi 5 mars');
  });

  it('finds the last message about an absence', () => {
    const base = {
      reasonId: null,
      reason: null,
      text: 'Bus',
      hasFile: false,
      canWithdraw: true,
      startsOn: DAY,
      startMinute: 605,
      endsOn: DAY,
      endMinute: 715,
    };
    const child = {
      statements: [
        { ...base, id: 'old', sentAt: '2027-03-04T10:00:00Z' },
        { ...base, id: 'new', sentAt: '2027-03-04T12:00:00Z' },
        {
          ...base,
          id: 'before',
          sentAt: '2027-03-04T13:00:00Z',
          startMinute: 500,
          endMinute: 605,
        },
      ],
    } as Child;
    expect(statementFor(child, absenceOf())?.id).toBe('new');
  });

  it('shows an announced day only once, when the pupil is really away', () => {
    const day = {
      startsOn: DAY,
      startMinute: 0,
      endsOn: DAY,
      endMinute: 1440,
    };
    const next = { ...day, startsOn: NEXT, endsOn: NEXT };
    const child = {
      absences: [absenceOf()],
      announced: [day, next],
    } as unknown as Child;
    expect(stillAnnounced(child)).toEqual([next]);
  });

  it('never tells one parent that the other one has written', () => {
    const child = { canJustify: true } as Child;
    const absence = absenceOf({ state: 'justified' });
    expect(detailOf(child, absence, true)).toBe('L’établissement va répondre.');
    expect(detailOf(child, absence, false)).toBe('L’établissement l’étudie.');
  });
});
