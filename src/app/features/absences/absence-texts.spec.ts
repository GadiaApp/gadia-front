import {
  Absence,
  Choice,
  classOf,
  decisionChanges,
  isToHandle,
  NO_CHANGE,
  familyText,
  spanOf,
  stateOf,
  uncalledClasses,
  weekOf,
} from './absence-texts';

const handling = (values: Partial<Absence['handling']> = {}) => ({
  version: 3,
  reasonId: null,
  familyState: 'none' as const,
  familyMessage: null,
  warnedAt: null,
  schoolState: 'open' as const,
  comment: null,
  isToReview: false,
  handledAt: null,
  ...values,
});

const absence = (values: Partial<Absence> = {}): Absence => ({
  id: 'one',
  date: '2027-03-09',
  startMinute: 485,
  endMinute: 595,
  isOver: false,
  isJustified: false,
  handling: handling(),
  ...values,
});

describe('Absence texts', () => {
  it('say since when a pupil is away, until the end of the day', () => {
    const now = { day: '2027-03-09', minute: 620 };
    expect(spanOf(absence(), now)).toBe('Depuis 8\u00a0h\u00a005');
    expect(spanOf(absence({ isOver: true }), now)).toBe(
      'De 8\u00a0h\u00a005 à 9\u00a0h\u00a055',
    );
    expect(spanOf(absence(), { day: '2027-03-10', minute: 480 })).toBe(
      'De 8\u00a0h\u00a005 à 9\u00a0h\u00a055',
    );
  });

  it('tell where the explanation of an absence stands', () => {
    expect(stateOf(handling())).toBe('to-justify');
    expect(stateOf(handling({ familyState: 'justified' }))).toBe('justified');
    expect(stateOf(handling({ familyState: 'asked' }))).toBe('incomplete');
    expect(
      stateOf(handling({ familyState: 'asked', schoolState: 'accepted' })),
    ).toBe('accepted');
    expect(stateOf(handling({ schoolState: 'refused' }))).toBe('refused');
  });

  it('ask for a decision when nothing is decided, or when the hours changed since', () => {
    expect(isToHandle(absence())).toBeTrue();
    const accepted = handling({ schoolState: 'accepted' });
    expect(isToHandle(absence({ handling: accepted }))).toBeFalse();
    const changed = { ...accepted, isToReview: true };
    expect(isToHandle(absence({ handling: changed }))).toBeTrue();
    expect(isToHandle(absence({ handling: null }))).toBeFalse();
  });

  it('only send what was changed', () => {
    const chosen: Choice = {
      reasonId: NO_CHANGE,
      familyState: NO_CHANGE,
      schoolState: 'refused',
      comment: null,
      familyMessage: '',
    };
    expect(decisionChanges(chosen)).toEqual({
      schoolState: 'refused',
      familyMessage: null,
    });
    expect(
      decisionChanges({ ...chosen, reasonId: '', comment: ' Vu à midi ' }),
    ).toEqual({
      schoolState: 'refused',
      familyMessage: null,
      reasonId: null,
      comment: 'Vu à midi',
    });
    expect(decisionChanges({ ...chosen, comment: '  ' })).toEqual({
      schoolState: 'refused',
      familyMessage: null,
      comment: null,
    });
  });

  it('gather the week of a class by pupil and by day, Saturday only when needed', () => {
    const lea = {
      id: 'l',
      firstName: 'Léa',
      lastName: 'Petit',
      className: '2de B',
    };
    const ali = {
      id: 'a',
      firstName: 'Ali',
      lastName: 'Amar',
      className: '2de B',
    };
    const away = { ...absence(), pupil: lea };
    const late = (date: string) => ({
      pupil: ali,
      minutes: 8,
      lesson: { id: date, date },
    });
    const week = weekOf({
      from: '2027-03-08',
      absences: [away],
      lates: [late('2027-03-08')],
    });
    expect(week.days.length).toBe(5);
    expect(week.rows.map(({ pupil }) => pupil.id)).toEqual(['a', 'l']);
    expect(week.rows[1].days[1].absences).toEqual([away]);
    expect(week.rows[0].days[0].lates.length).toBe(1);
    const saturday = weekOf({
      from: '2027-03-08',
      absences: [],
      lates: [late('2027-03-13')],
    });
    expect(saturday.days.length).toBe(6);
  });

  it('name each class whose roll call is missing, once', () => {
    const lesson = (...names: string[]) => ({
      lesson: { groups: names.map((name) => ({ id: name, name })) },
    });
    expect(
      uncalledClasses([lesson('2de B'), lesson('1re A', '2de B')]),
    ).toEqual(['1re A', '2de B']);
    expect(classOf({ className: null })).toBe('Sans classe');
  });

  it('opens the absence again with a question to the family', () => {
    expect(
      decisionChanges({
        reasonId: NO_CHANGE,
        familyState: 'asked',
        schoolState: 'accepted',
        comment: null,
        familyMessage: ' Un justificatif ? ',
      }),
    ).toEqual({
      familyState: 'asked',
      schoolState: 'open',
      familyMessage: 'Un justificatif ?',
    });
  });

  it('says what the family knows', () => {
    const now = { day: '2027-03-09', minute: 700 };
    const say = (values: Partial<Absence['handling']>) =>
      familyText(absence({ handling: handling(values) }), now);
    const at = (day: string) => new Date(`${day}T10:12:00`).toISOString();
    expect(say({})).toBe('À prévenir');
    expect(say({ warnedAt: at('2027-03-09') })).toBe('Prévenue à 10 h 12');
    expect(say({ warnedAt: at('2027-03-08') })).toBe('Prévenue le 8 mars');
    expect(say({ familyState: 'justified' })).toBe('A répondu');
    expect(say({ schoolState: 'accepted' })).toBe('');
  });
});
