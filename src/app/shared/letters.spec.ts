import { LetterVariables, unknownWords } from './letters';

const VARIABLES = {
  absences: ['élève', 'absences'],
  threshold: ['élève'],
  summons: ['élève', 'jour'],
} as unknown as LetterVariables;

describe('Words of a letter', () => {
  it('are known or not, for each kind', () => {
    const text = '{élève} le {jour} : {motif}';
    expect(unknownWords(text, 'absences', VARIABLES)).toEqual([
      'jour',
      'motif',
    ]);
    expect(unknownWords(text, 'summons', VARIABLES)).toEqual(['motif']);
    expect(
      unknownWords('{élève}'.normalize('NFD'), 'threshold', VARIABLES),
    ).toEqual([]);
  });
});
