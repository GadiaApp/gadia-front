import { fromCells, gridOf, HoursRule, toCells, withRule } from './hours-plan';

const slot = (weekday: number, startMinute: number, endMinute: number) => ({
  weekday,
  startMinute,
  endMinute,
  countedMinutes: 60,
  hasBreakAfter: false,
  hasRecessAfter: false,
  canStartInside: false,
});
const SLOTS = [
  slot(1, 480, 535),
  slot(1, 535, 590),
  slot(1, 610, 665),
  slot(3, 480, 535),
  slot(3, 550, 605),
];
const GRID = gridOf(SLOTS);

const rule = (
  weekday: number,
  startMinute: number,
  endMinute: number,
  more: Partial<HoursRule> = {},
): HoursRule => ({
  weekday,
  startMinute,
  endMinute,
  weeks: 'all',
  isRequired: true,
  ...more,
});

describe('The hours when somebody is not available', () => {
  it('has a line for each start, closed on the days without it', () => {
    expect(GRID.starts).toEqual([480, 535, 550, 610]);
    expect(GRID.days).toEqual([
      { label: 'Lundi', slots: 4, closed: [2] },
      { label: 'Mercredi', slots: 4, closed: [1, 3] },
    ]);
  });

  it('paints a rule on its lessons, breaks included', () => {
    const { cells, others } = toCells([rule(1, 480, 665)], GRID);
    expect(cells.map(({ day, slot: line }) => [day, line])).toEqual([
      [0, 0],
      [0, 1],
      [0, 3],
    ]);
    expect(others).toEqual([]);
  });

  it('writes the lessons that follow each other as one rule', () => {
    const rules = [
      rule(1, 480, 665),
      rule(3, 550, 605, { weeks: 'a', isRequired: false }),
    ];
    expect(fromCells(toCells(rules, GRID).cells, GRID)).toEqual(rules);
  });

  it('cuts a rule where the degree or the week changes', () => {
    const rules = [
      rule(1, 480, 535),
      rule(1, 535, 590, { isRequired: false }),
      rule(1, 610, 665, { weeks: 'b', isRequired: false }),
    ];
    expect(fromCells(toCells(rules, GRID).cells, GRID)).toEqual(rules);
  });

  it('keeps apart what the grid cannot show', () => {
    const evening = rule(1, 1080, 1140);
    const half = rule(1, 500, 590);
    const saturday = rule(6, 480, 535);
    const { cells, others } = toCells([evening, half, saturday], GRID);
    expect(cells).toEqual([]);
    expect(others).toEqual([evening, half, saturday]);
  });

  it('shows both weeks as one when they say the same', () => {
    const both = [
      rule(1, 480, 535, { weeks: 'a' }),
      rule(1, 480, 535, { weeks: 'b' }),
    ];
    expect(fromCells(toCells(both, GRID).cells, GRID)).toEqual([
      rule(1, 480, 535),
    ]);
  });

  it('never hides that the two weeks have different degrees', () => {
    const first = rule(1, 480, 535, { weeks: 'a' });
    const second = rule(1, 480, 535, { weeks: 'b', isRequired: false });
    const { cells, others } = toCells([first, second], GRID);
    expect(cells.length).toBe(1);
    expect(others).toEqual([second]);
  });

  it('adds a rule in the order of the week, once', () => {
    const [first, second] = [rule(3, 480, 535), rule(1, 480, 535)];
    expect(withRule([first], second)).toEqual([second, first]);
    expect(withRule([first], first)).toEqual([first]);
  });
});
