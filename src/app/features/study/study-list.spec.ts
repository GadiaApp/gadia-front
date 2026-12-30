import {
  arrange,
  hintOf,
  listOf,
  startMarks,
  StudyCall,
  StudyPupil,
} from './study-list';

const pupil = (id: string, values: Partial<StudyPupil> = {}): StudyPupil => ({
  pupil: { id, firstName: id, lastName: 'Martin', className: '2de B' },
  isPresent: null,
  isExpected: true,
  isAnnounced: false,
  isElsewhere: false,
  isAway: false,
  isRelative: false,
  ...values,
});

const call = (...pupils: StudyPupil[]) =>
  ({ place: 'study', version: 2, pupils }) as unknown as StudyCall;

describe('List of a study period', () => {
  it('begins with everybody there, but for who is elsewhere or announced away', () => {
    const marks = startMarks(
      call(
        pupil('ana'),
        pupil('bob', { isElsewhere: true }),
        pupil('cléo', { isPresent: false }),
        pupil('dan', { isRelative: true }),
        pupil('eva', { isAnnounced: true }),
      ),
    );
    expect(listOf(marks, 2)).toEqual({
      version: 2,
      present: ['ana'],
      absent: ['cléo', 'eva'],
    });
  });

  it('shows first who may be missing', () => {
    const away = pupil('zoé', { isAway: true });
    const known = arrange([pupil('ana'), away]);
    expect(known.map((one) => one.pupil.id)).toEqual(['zoé', 'ana']);
    expect(hintOf(away, 'study')).toBe('Manquait au cours d’avant');
  });

  it('tells where a pupil is, and who was not expected', () => {
    expect(hintOf(pupil('a', { isElsewhere: true }), 'study')).toBe('Au CDI');
    const added = pupil('b', { isExpected: false });
    expect(hintOf(added, 'study')).toBe('Pas attendu ici');
    expect(hintOf(added, 'library')).toBeUndefined();
  });
});
