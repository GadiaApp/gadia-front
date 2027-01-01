import {
  Closure,
  describeDays,
  drawYear,
  findProblems,
  hasGapBefore,
  proposePlan,
  sortPlans,
  summarize,
} from './calendar';

const YEAR = { startsOn: '2026-09-01', endsOn: '2027-08-31' };
const term = (name: string, startsOn: string, endsOn: string) => ({
  name,
  startsOn,
  endsOn,
});

describe('School calendar', () => {
  it('proposes terms that the API accepts', () => {
    for (const model of ['trimesters', 'semesters'] as const) {
      const { terms } = proposePlan(model, YEAR, []);
      expect(findProblems(terms, YEAR)).toEqual([]);
      expect(terms.some((_, index) => hasGapBefore(terms, index))).toBeFalse();
      expect(terms[0].startsOn).toBe(YEAR.startsOn);
      expect(terms.at(-1)?.endsOn).toBe('2027-06-30');
    }
  });

  it('names the days that two terms share', () => {
    const terms = [
      term('1er trimestre', '2026-09-01', '2026-11-27'),
      term('2e trimestre', '2026-11-23', '2027-03-05'),
    ];
    const problems = findProblems(terms, YEAR);
    expect(problems.map(({ index, text }) => [index, text])).toEqual([
      [1, 'Commence avant la fin du 1er trimestre, le 27 novembre.'],
    ]);
    expect(summarize(problems)).toBe(
      'Deux périodes se chevauchent du 23 novembre au 27 novembre.',
    );
  });

  it('finds the dates that are missing, reversed or out of the year', () => {
    const textOf = (startsOn: string, endsOn: string) =>
      summarize(findProblems([term('1', startsOn, endsOn)], YEAR));
    expect(textOf('', '2026-11-27')).toBe('Donnez les deux dates.');
    expect(textOf('2026-11-27', '2026-11-26')).toBe(
      'La fin est avant le début.',
    );
    expect(textOf('2026-08-31', '2026-11-26')).toContain('en dehors');
    expect(textOf('2026-09-01', '2027-08-31')).toBe('');
  });

  it('tells a long gap from a weekend', () => {
    const terms = (startsOn: string) => [
      term('1', '2026-09-01', '2026-11-27'),
      term('2', startsOn, '2027-03-05'),
    ];
    expect(hasGapBefore(terms('2026-11-30'), 1)).toBeFalse();
    expect(hasGapBefore(terms('2026-12-07'), 1)).toBeTrue();
    expect(hasGapBefore(terms('2026-12-07'), 0)).toBeFalse();
  });

  it('shows the plan of the first level first', () => {
    const plan = (id: string, levelIds: string[]) => ({
      id,
      name: id,
      version: 1,
      levelIds,
      terms: [],
    });
    const levels = [
      { id: 'l1', name: 'Seconde', shortName: null },
      { id: 'l2', name: 'Terminale', shortName: null },
    ];
    const plans = [plan('none', []), plan('two', ['l2']), plan('one', ['l1'])];
    expect(sortPlans(plans, levels).map(({ id }) => id)).toEqual([
      'one',
      'two',
      'none',
    ]);
  });

  it('draws the plans, the levels without any, and the closures', () => {
    const levels = [
      { id: 'l1', name: 'Seconde', shortName: null },
      { id: 'l2', name: 'Terminale', shortName: null },
    ];
    const plan = {
      id: 'p1',
      name: 'Trimestres',
      version: 1,
      levelIds: ['l1'],
      terms: [
        term('1er trimestre', '2026-09-01', '2026-11-27'),
        term('Trimestre 2', '2026-11-23', '2027-03-05'),
        term('3e trimestre', '', '2027-06-30'),
      ],
    };
    const armistice = {
      id: 'c1',
      name: 'Armistice',
      kind: 'public_holiday' as const,
      startsOn: '2026-11-11',
      endsOn: '2026-11-11',
    };
    const draw = (closures: Closure[]) =>
      drawYear(
        YEAR,
        [plan, { ...plan, levelIds: [] }],
        [levels[1]],
        levels,
        closures,
      );
    const [drawn, missing, closed] = draw([armistice]);
    expect([drawn.label, drawn.detail]).toEqual(['Seconde', 'Trimestres']);
    expect(
      drawn.bars.map(({ short, tone, from, to }) => [short, tone, from, to]),
    ).toEqual([
      ['1er', undefined, '2026-09-01', '2026-11-27'],
      ['2', undefined, '2026-11-23', '2027-03-05'],
      [undefined, 'conflict', '2026-11-23', '2026-11-27'],
    ]);
    expect(missing).toEqual({
      label: 'Terminale',
      bars: [],
      missing: 'Sans découpage',
    });
    expect(closed.bars[0].name).toBe('Armistice');
    expect(draw([]).length).toBe(2);
    expect(describeDays(armistice)).toBe('Le 11 novembre');
  });
});
