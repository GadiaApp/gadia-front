import { compareChoices, PaperForm } from './form-texts';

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
});
