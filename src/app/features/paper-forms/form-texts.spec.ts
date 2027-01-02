import {
  compareChoices,
  describeCount,
  isWholeAnswer,
  PaperForm,
} from './form-texts';

const answer = (id: string, answerIds: string[], choice: object | null) => ({
  id,
  choice,
  sheet: { state: 'answered', isOwnFamily: false, answerIds },
});
const compare = (...pupils: object[]) => {
  const { fresh, different } = compareChoices({
    levelId: 'l1',
    pupils,
  } as unknown as PaperForm);
  return [fresh, different].map((list) => list.map(({ id }) => id));
};

describe('Wishes read on paper', () => {
  it('are the same whatever their order', () => {
    const known = { levelId: 'l1', subjectIds: ['b', 'a'] };
    expect(compare(answer('u1', ['a', 'b'], known))).toEqual([[], []]);
  });

  it('differ from the same subjects chosen for another level', () => {
    const known = { levelId: 'l2', subjectIds: ['a', 'b'] };
    expect(compare(answer('u1', ['a', 'b'], known))).toEqual([[], ['u1']]);
  });

  it('change nothing for a pupil who ticked no box', () => {
    const known = { levelId: 'l1', subjectIds: ['a', 'b'] };
    expect(compare(answer('u1', [], known), answer('u2', [], null))).toEqual([
      [],
      [],
    ]);
  });

  it('take a series for what the pupil already has', () => {
    const known = { levelId: 'l1', subjectIds: [], seriesId: 'sti' };
    expect(compare(answer('u1', ['sti'], known))).toEqual([[], []]);
    expect(compare(answer('u1', ['a', 'b'], known))).toEqual([[], ['u1']]);
  });
});

describe('Answer of a sheet', () => {
  const options = [
    { id: 'a', label: 'Arts' },
    { id: 'b', label: 'SVT' },
    { id: 'sti', label: 'STI2D', isSeries: true },
  ];

  it('is so many specialities, or a series alone', () => {
    const form = { count: 2, options };
    expect(isWholeAnswer(['a', 'b'], form)).toBeTrue();
    expect(isWholeAnswer(['sti'], form)).toBeTrue();
    expect(isWholeAnswer(['a'], form)).toBeFalse();
    expect(isWholeAnswer(['a', 'sti'], form)).toBeFalse();
  });

  it('only speaks of a series when the sheet has one', () => {
    expect(describeCount({ count: 2, options })).toContain('une seule série');
    expect(describeCount({ count: 2, options: options.slice(0, 2) })).toBe(
      'Il en faut 2.',
    );
  });
});
