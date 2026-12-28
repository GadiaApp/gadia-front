import {
  describeCause,
  describeFailedCalculation,
  describeLeftOut,
  describeMissing,
  Finding,
  findPreset,
  levelsOf,
  Names,
  sortFamilies,
} from './calculation-texts';

const LESSONS = new Map([
  ['l1', 'Anglais, 2de B'],
  ['l2', 'EPS, 2de B'],
]);
const GROUPS = new Map([
  ['g1', '2de B'],
  ['g2', '1re C'],
]);
const names: Names = {
  weekCount: 1,
  lesson: (id) => LESSONS.get(id) ?? '',
  person: () => 'Claire Martin',
  group: (id) => GROUPS.get(id) ?? '',
  room: () => 'Labo 3',
  roomType: () => 'Sciences',
};

const finding = (more: Partial<Finding>): Finding => ({
  cause: 'other',
  isProven: true,
  lessonIds: [],
  resources: [],
  required: null,
  available: null,
  families: [],
  ...more,
});

const textOf = (more: Partial<Finding>) =>
  describeCause(finding(more), names).text;

describe('What blocks a calculation', () => {
  it('names the teacher who has too many lessons', () => {
    const { text, link } = describeCause(
      finding({
        cause: 'teacher_overloaded',
        resources: [{ kind: 'teacher', id: 't1' }],
        required: 22,
        available: 18,
      }),
      names,
    );
    expect(text).toBe(
      'Claire Martin a 22 créneaux de cours, et 18 sont possibles.',
    );
    expect(link).toBe('constraints');
  });

  it('says when the numbers are those of two weeks', () => {
    const { text } = describeCause(
      finding({
        cause: 'teacher_overloaded',
        resources: [{ kind: 'teacher', id: 't1' }],
        required: 44,
        available: 36,
      }),
      { ...names, weekCount: 2 },
    );
    expect(text).toBe(
      'Claire Martin a 44 créneaux de cours sur deux semaines, et 36 sont possibles.',
    );
  });

  it('names the classes and the rooms', () => {
    expect(
      textOf({
        cause: 'students_overloaded',
        resources: [
          { kind: 'group', id: 'g1' },
          { kind: 'group', id: 'g2' },
        ],
      }),
    ).toBe('Les élèves de 2de B et 1re C ont plus de cours que de créneaux.');
    expect(
      textOf({
        cause: 'no_room_of_type',
        resources: [{ kind: 'roomType', id: 's' }],
      }),
    ).toBe('Aucune salle « Sciences » n’est disponible.');
  });

  it('names the lessons that cannot go together', () => {
    expect(
      textOf({ cause: 'conflicting_locks', lessonIds: ['l1', 'l2'] }),
    ).toBe(
      'Des séances qui ne doivent pas bouger se gênent : Anglais, 2de B ; EPS, 2de B.',
    );
  });

  it('never shows a code', () => {
    expect(textOf({ cause: 'other' })).toBe(
      'Des règles ne peuvent pas être respectées ensemble.',
    );
    const unknown = { code: 'new_code', count: 2 } as never;
    expect(describeLeftOut(unknown)).toBe('Une autre règle de l’établissement');
    expect(describeFailedCalculation('NEW_CODE')).toBe(
      'Gadia n’a pas pu terminer ce calcul.',
    );
  });
});

describe('What is missing before a calculation', () => {
  it('says how many and where to go', () => {
    const { text, link } = describeMissing(
      { code: 'group_size', ids: ['g1', 'g2'] },
      names,
    );
    expect(text).toBe('2 groupes n’ont aucun élève : 2de B et 1re C.');
    expect(link).toBe('classes');
  });

  it('names a few only', () => {
    const ids = Array.from({ length: 9 }, () => 'g1');
    const { text } = describeMissing({ code: 'group_size', ids }, names);
    expect(text).toBe(
      '9 groupes n’ont aucun élève : 2de B, 2de B, 2de B, 2de B, 2de B et 4 autres.',
    );
  });
});

describe('The rules that a school can set aside', () => {
  it('start with those that the last result has named', () => {
    const sorted = sortFamilies([
      finding({ families: ['lunch'] }),
      finding({ families: ['days', 'lunch'] }),
    ]);
    expect(sorted.length).toBe(8);
    expect(sorted.filter(({ isNamed }) => isNamed).map(({ id }) => id)).toEqual(
      ['days', 'lunch'],
    );
    expect(sorted.slice(0, 2).every(({ isNamed }) => isNamed)).toBeTrue();
  });
});

describe('The preferences', () => {
  it('are recognised when they are one of the presets', () => {
    expect(findPreset(levelsOf('pupils'))).toBe('pupils');
    expect(findPreset({ ...levelsOf('pupils'), teacherDays: 4 })).toBeNull();
  });
});
