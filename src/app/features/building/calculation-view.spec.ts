import { Calculation } from './calculation-texts';
import { durationsUpTo, outcomeOf, stepsOf, viewOf } from './calculation-view';

const calculation = (more: Partial<Calculation>) =>
  ({ state: 'running', stage: null, ...more }) as Calculation;

describe('The page of a calculation', () => {
  it('shows the settings, the wait, then the result', () => {
    expect(viewOf(null)).toBe('settings');
    expect(viewOf(calculation({ state: 'waiting' }))).toBe('progress');
    expect(viewOf(calculation({ state: 'stopping' }))).toBe('progress');
    expect(viewOf(calculation({ state: 'finished' }))).toBe('outcome');
    expect(viewOf(calculation({ state: 'failed' }))).toBe('outcome');
  });

  it('starts again once a timetable was accepted', () => {
    expect(viewOf(calculation({ state: 'accepted' }))).toBe('settings');
  });

  it('never says that it looked for causes when it did not', () => {
    const titlesOf = (one: Calculation) =>
      stepsOf(one).steps.map(({ title }) => title);
    const improving = calculation({ stage: 'improving' });
    expect(titlesOf(improving)).not.toContain('Recherche des causes');
    expect(stepsOf(improving).current).toBe(3);
    const explaining = calculation({ stage: 'explaining' });
    expect(titlesOf(explaining)).toContain('Recherche des causes');
    expect(stepsOf(explaining).current).toBe(3);
  });

  it('waits before the first news', () => {
    expect(stepsOf(calculation({ state: 'waiting' })).current).toBe(0);
    expect(stepsOf(calculation({})).current).toBe(0);
  });

  it('never takes an answer for another', () => {
    const ended = (more: Partial<Calculation>) =>
      outcomeOf(
        calculation({
          state: 'finished',
          startedAt: '2027-03-01T08:00:00Z',
          endedAt: '2027-03-01T08:10:00Z',
          maxSeconds: 600,
          ...more,
        }),
      );
    expect(ended({ outcome: 'complete' })).toBe('complete');
    expect(ended({ outcome: 'impossible' })).toBe('impossible');
    expect(ended({ outcome: 'undecided' })).toBe('late');
    expect(ended({ outcome: 'undecided', maxSeconds: 1800 })).toBe('stopped');
    expect(ended({ state: 'failed', outcome: null })).toBe('failed');
  });

  it('offers no longer than what the service accepts', () => {
    const secondsUpTo = (most: number) =>
      durationsUpTo(most).map(({ seconds }) => seconds);
    expect(secondsUpTo(3600)).toEqual([600, 1800, 3600]);
    expect(secondsUpTo(1800)).toEqual([600, 1800]);
    expect(secondsUpTo(300)).toEqual([300]);
  });
});
