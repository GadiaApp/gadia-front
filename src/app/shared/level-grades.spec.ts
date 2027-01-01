import { canHaveSpecialities } from './level-grades';

describe('The levels with specialities', () => {
  const CASES: [string, boolean][] = [
    ['6e', false],
    ['5ème', false],
    ['Quatrième', false],
    ['3eme SEGPA', false],
    ['Seconde', false],
    ['2nde générale', false],
    ['2DE', false],
    ['Première', true],
    ['1re générale', true],
    ['Terminale', true],
    ['Tle', true],
    ['Cycle terminal', true],
  ];
  for (const [name, expected] of CASES)
    it(`are ${expected ? '' : 'not '}${name}`, () => {
      expect(canHaveSpecialities({ name })).toBe(expected);
    });
});
