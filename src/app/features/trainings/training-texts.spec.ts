import {
  describeNew,
  findBelow,
  suggestShortName,
  suggestTrainings,
  Training,
} from './training-texts';

const level = (id: string, name: string) => ({ id, name, shortName: null });
const LEVELS = [
  level('2', 'Seconde'),
  level('1', 'Première'),
  level('t', 'Terminale'),
];
const training = (id: string, levelId: string, name: string): Training => ({
  id,
  levelId,
  name,
  shortName: null,
  hasElectives: false,
  isDefault: false,
  nextId: null,
  electiveIds: [],
  optionIds: [],
});

describe('Trainings of a level', () => {
  it('suggests a short name for a usual level only', () => {
    expect(suggestShortName('Première')).toBe('1RE');
    expect(suggestShortName('Terminale')).toBe('TLE');
    expect(suggestShortName('3e')).toBe('3E');
    expect(suggestShortName('Première pro')).toBe('');
    expect(suggestShortName('ULIS')).toBe('');
  });

  it('suggests the series that a level does not have, and none in Seconde', () => {
    const known = [training('a', '1', 'sti2d')];
    const names = suggestTrainings(LEVELS[1], known);
    expect(names[0]).toBe('Générale');
    expect(names).not.toContain('STI2D');
    expect(suggestTrainings(LEVELS[0], [])).toEqual([]);
  });

  it('ties the trainings of the same name from one level to the next', () => {
    const last = training('x', 't', 'STL');
    expect(describeNew('STL', LEVELS[1], LEVELS, [last])).toEqual({
      name: 'STL',
      shortName: '1STL',
      hasElectives: false,
      nextId: 'x',
    });
    const first = training('y', '1', 'STL');
    expect(findBelow('STL', LEVELS[2], LEVELS, [first])).toBe(first);
  });
});
