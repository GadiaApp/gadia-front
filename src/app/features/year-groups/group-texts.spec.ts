import {
  combine,
  describeNeed,
  describeReason,
  firstLevel,
  PupilChoice,
  pupilsOf,
  Unplaced,
} from './group-texts';

const LEVELS = ['2de', '1re', 'Tle'].map((name) => ({ id: name, name }));
const pupil = (
  id: string,
  former: string | null,
  choice: PupilChoice['choice'] = null,
  next: string | null = null,
) => {
  const inClass = (levelId: string | null) =>
    levelId ? { id: levelId, name: levelId, levelId } : null;
  return {
    id,
    firstName: id,
    lastName: id,
    choice,
    formerClass: inClass(former),
    nextClass: inClass(next),
  } as PupilChoice;
};
const chose = (levelId: string, ...subjectIds: string[]) => ({
  levelId,
  subjectIds,
});
const names = (ids: string[]) => [...ids].sort().join(', ');

describe('The groups of a year to come', () => {
  it('gather the pupils of a level, wherever they come from', () => {
    const pupils = [
      pupil('goes up', '2de'),
      pupil('repeats', '2de', null, '2de'),
      pupil('stays by choice', '1re', chose('1re', 'maths')),
      pupil('leaves', 'Tle'),
      pupil('arrives', null, null, '1re'),
    ];
    const found = pupilsOf(pupils, LEVELS, '1re').map(({ id }) => id);
    expect(found).toEqual(['goes up', 'stays by choice', 'arrives']);
  });

  it('open on the level where something is chosen, or on the second one', () => {
    expect(firstLevel([], LEVELS)?.id).toBe('1re');
    const pupils = [pupil('a', '1re', chose('Tle', 'maths'))];
    expect(firstLevel(pupils, LEVELS)?.id).toBe('Tle');
  });

  it('count the same subjects together, in any order', () => {
    const pupils = [
      ...['a', 'b', 'c'].map((id) => pupil(id, '2de', chose('1re', 'x', 'y'))),
      pupil('d', '2de', chose('1re', 'y', 'x')),
      pupil('e', '2de', chose('1re', 'z')),
      pupil('f', '2de'),
    ];
    const found = combine(pupils, names);
    expect(
      found.map(({ name, count, isRare }) => [name, count, isRare]),
    ).toEqual([
      ['x, y', 4, false],
      ['z', 1, true],
    ]);
  });

  const SIZES = { minSize: 20, maxSize: 35, maxTogether: 1 };
  const needs: [string, number, object, boolean][] = [
    ['2 groupes, environ 28 élèves chacun', 56, {}, false],
    ['Réglage manquant', 56, { minSize: null }, true],
    ['Le minimum dépasse le maximum', 56, { minSize: 36 }, true],
    ['Il faut 4 groupes, et 3 au plus sont possibles', 106, {}, true],
    ['1 groupe, environ 12 élèves. C’est moins que le minimum', 12, {}, true],
    ['Aucun élève', 0, {}, false],
  ];
  for (const [text, count, change, isProblem] of needs)
    it(`say what a subject needs: ${text}`, () => {
      const need = describeNeed(count, { ...SIZES, ...change }, 3);
      expect(need).toEqual({ text, isProblem });
    });

  const reasons: [string, object | null][] = [
    [
      'Aucun groupe de maths, ni de svt.',
      {
        code: 'no_group',
        subjects: [
          { subjectId: 'maths', block: null },
          { subjectId: 'svt', block: null },
        ],
      },
    ],
    [
      'maths et svt n’existent que dans le bloc 2. Ils ont cours en même temps.',
      {
        code: 'same_block',
        subjects: [
          { subjectId: 'maths', block: 1 },
          { subjectId: 'svt', block: 1 },
        ],
      },
    ],
    [
      'maths est complet dans le bloc 1.',
      { code: 'full', subjects: [{ subjectId: 'maths', block: 0 }] },
    ],
    ['Ses matières tombent en même temps.', { code: 'clash', subjects: [] }],
    ['Une place est maintenant possible.', null],
  ];
  for (const [text, reason] of reasons)
    it(`say why a pupil waits: ${text}`, () => {
      const one = { id: 'p', hasPlace: !reason, reason, opening: null };
      expect(describeReason(one as Unplaced, (id) => id)).toBe(text);
    });
});
