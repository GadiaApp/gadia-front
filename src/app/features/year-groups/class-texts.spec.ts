import {
  Classes,
  comparePlaces,
  describeTraits,
  findHomeless,
  findProblems,
  Places,
} from './class-texts';

const names = { pupil: (id: string) => id, subject: (id: string) => id };

const school = (values: Partial<Classes> = {}): Classes => ({
  version: 1,
  classes: ['A', 'B'].map((id) => ({
    id,
    name: `1re ${id}`,
    maxSize: 2,
    trainingIds: [],
  })),
  rules: [],
  maxElectives: null,
  priorities: ['options', 'apart', 'together', 'behaviour', 'sizes'],
  gathered: [],
  planTypes: [],
  pupils: ['Léa', 'Nina', 'Paul'].map((id) => ({
    id,
    firstName: id,
    lastName: id,
    className: null,
    trainingId: null,
    subjectIds: [`spé ${id}`],
    optionIds: id === 'Paul' ? [] : ['Latin'],
  })),
  wishes: [],
  plan: null,
  ...values,
});
const at = (...classIds: (string | null)[]): Places =>
  new Map(['Léa', 'Nina', 'Paul'].map((id, rank) => [id, classIds[rank]]));
const textsOf = (data: Classes, places: Places) =>
  findProblems(data, places, names).map(({ text }) => text);

describe('The classes of a year to come', () => {
  const latin = (rule: object) =>
    school({
      rules: [
        {
          subjectId: 'Latin',
          classIds: [],
          maxClasses: null,
          isSpread: false,
          ...rule,
        },
      ],
    });
  const wish = (kind: 'never' | 'apart' | 'together') =>
    school({ wishes: [{ id: 'w', kind, pupilIds: ['Léa', 'Paul'] }] });

  it('says what each class has in common, without any name', () => {
    const traits = [
      { code: 'repeaters' as const, classId: 'A', count: 1 },
      { code: 'repeaters' as const, classId: 'B', count: 2 },
      { code: 'formerClasses' as const, classId: 'A', count: 3 },
    ];
    expect(describeTraits({ traits, isMoved: false }, 'A')).toBe(
      '1 redoublant et 3 anciennes classes',
    );
    expect(describeTraits({ traits, isMoved: true }, 'B')).toBe(
      '2 redoublants, au dernier calcul',
    );
    expect(describeTraits({ traits: [], isMoved: true }, 'A')).toBe('');
  });

  const CASES: [string, Classes, Places, string[]][] = [
    ['nothing asked', school(), at('A', 'A', 'B'), []],
    [
      'an option in the wrong class',
      latin({ classIds: ['A'] }),
      at('A', 'B', 'B'),
      ['Nina a l’option Latin. Elle se fait en 1re A.'],
    ],
    [
      'an option in too many classes',
      latin({ maxClasses: 1 }),
      at('A', 'B', 'B'),
      ['Latin est dans 2 classes. Vous en vouliez 1 au plus.'],
    ],
    [
      'two pupils to keep apart',
      wish('never'),
      at('A', null, 'A'),
      ['Léa et Paul sont ensemble. Vous vouliez ne jamais les réunir.'],
    ],
    [
      'two pupils to put together',
      wish('together'),
      at('A', null, 'B'),
      ['Léa et Paul ne sont pas réunis. Paul est en 1re B.'],
    ],
    ['a pupil without a class', wish('together'), at('A', null, null), []],
    [
      'too many specialities',
      school({ maxElectives: 1 }),
      at('A', 'A', 'B'),
      ['1re A a 2 spécialités différentes. Vous en vouliez 1 au plus.'],
    ],
    [
      'too many pupils',
      school(),
      at('A', 'A', 'A'),
      ['1re A a 3 élèves. Son maximum est 2.'],
    ],
  ];
  for (const [name, data, places, texts] of CASES)
    it(`say in words: ${name}`, () => {
      expect(textsOf(data, places)).toEqual(texts);
    });

  it('tell what a move breaks and repairs', () => {
    const [only] = comparePlaces(
      wish('apart'),
      at('A', 'B', 'A'),
      'Paul',
      names,
    );
    expect([only.name, only.broken.length, only.repaired]).toEqual([
      '1re B',
      0,
      1,
    ]);
  });
});

describe('Trainings that no class takes', () => {
  const pupils = ['g', 's', 's', null].map((trainingId) => ({ trainingId }));

  it('counts their pupils', () => {
    expect(findHomeless(pupils, [['g']])).toEqual([
      { trainingId: 's', count: 2 },
    ]);
  });

  it('finds none once a class takes everybody', () => {
    expect(findHomeless(pupils, [['g'], []])).toEqual([]);
  });
});
