import {
  Asked,
  findLack,
  findShared,
  findStage,
  raise,
} from './orientation-texts';

const ask = (trainingId: string | null, ...subjectIds: string[]): Asked => ({
  levelId: 'l1',
  trainingId,
  subjectIds,
});
const training = (id: string, hasElectives: boolean) => ({
  id,
  levelId: 'l1',
  name: id,
  shortName: null,
  hasElectives,
  isDefault: false,
  nextId: null,
  electiveIds: [],
  optionIds: [],
});
const TRAININGS = [training('g', true), training('s', false)];
const orientation = (intentions: Asked[], finals: Asked[]) => ({
  id: 'p',
  intentions,
  finals,
  decidedId: null,
});

describe('Orientation of the pupils', () => {
  it('shares the same requests whatever the order of the specialities', () => {
    expect(findShared([[ask('g', 'a', 'b')], [ask('g', 'b', 'a')]])).toEqual([
      ask('g', 'a', 'b'),
    ]);
    expect(findShared([[ask('g')], [ask('s')]])).toBeNull();
  });

  it('opens the intentions until a request is final', () => {
    expect(findStage([orientation([ask('g')], [])])).toBe('intention');
    expect(findStage([orientation([ask('g')], [ask('s')])])).toBe('final');
    expect(findStage([undefined])).toBe('final');
  });

  it('only counts the specialities of a final choice', () => {
    const requests = [ask('s'), ask('g', 'a')];
    expect(findLack(requests, TRAININGS, 'final', 3)).toBe(
      'Choisissez 3 spécialités pour le vœu 2.',
    );
    expect(findLack(requests, TRAININGS, 'intention', 3)).toBe('');
    expect(findLack([ask(null)], TRAININGS, 'intention', 3)).toBe(
      'Choisissez la formation du vœu 1.',
    );
  });

  it('raises a request by one place', () => {
    expect(raise(['a', 'b', 'c'], 2)).toEqual(['a', 'c', 'b']);
  });
});
