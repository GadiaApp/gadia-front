import { describeItem, Item } from './review-texts';

const lesson = (values: Item['values']) =>
  describeItem({ subject: 'lesson', values } as Item).map((text) =>
    text.replace(/\u00a0/g, ' '),
  );

const HOURS = { weekday: 1, startMinute: 480, endMinute: 595 };

describe('Lines of an import', () => {
  it('tell when and where a lesson takes place', () => {
    expect(
      lesson({
        ...HOURS,
        weeks: 'a',
        teachers: [{ ref: 't1', name: 'Hélène Faure' }],
        rooms: [{ ref: 'r1', name: 'B201' }],
      }),
    ).toEqual([
      'Lundi de 8 h à 9 h 55, semaine A',
      'Professeurs : Hélène Faure',
      'Salles : B201',
    ]);
  });

  it('tell that a lesson has no teacher on purpose', () => {
    const values = { ...HOURS, weeks: 'all' as const, teachers: [] };
    expect(lesson({ ...values, hasOwnTeachers: true })).toEqual([
      'Lundi de 8 h à 9 h 55',
      'Sans professeur',
    ]);
    expect(lesson({ ...values, hasOwnTeachers: false })).toHaveSize(1);
  });
});
