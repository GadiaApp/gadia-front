import { matchSpecialities } from './specialities';
import { Subject } from './subject-list';

const subject = (name: string, values: Partial<Subject> = {}): Subject => ({
  id: name,
  name,
  shortName: name,
  code: null,
  colour: 1,
  isActive: true,
  isElective: false,
  isGeneric: false,
  wholeId: null,
  ...values,
});

const find = (subjects: Subject[], name: string) =>
  matchSpecialities(subjects).find((one) => one.speciality.name === name)!;

describe('The specialities of a school', () => {
  it('are the subjects that say so, before those of everybody', () => {
    const subjects = ['Mathématiques', 'Spécialité mathématiques'].map((name) =>
      subject(name),
    );
    expect(find(subjects, 'Mathématiques').subject?.name).toBe(
      'Spécialité mathématiques',
    );
    expect(find(subjects.slice(0, 1), 'Mathématiques').subject?.name).toBe(
      'Mathématiques',
    );
  });

  it('are not the options of the same name', () => {
    const subjects = ['Latin', 'Arts plastiques', 'Anglais'].map((name) =>
      subject(name),
    );
    const names = ['LLCA : latin', 'Arts : arts plastiques', 'LLCER : anglais'];
    expect(names.map((name) => find(subjects, name).subject)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('tell the two specialities of English apart', () => {
    const subjects = [
      subject('Spécialité LLCE anglais monde contemporain'),
      subject('Spécialité LLCE anglais'),
    ];
    expect(find(subjects, 'LLCER : anglais').subject).toBe(subjects[1]);
    expect(find(subjects, 'LLCER : anglais, monde contemporain').subject).toBe(
      subjects[0],
    );
  });

  it('gather what one of them is taught as', () => {
    const subjects = [
      subject('Spécialité HLP (lettres)'),
      subject('Spécialité HLP (philosophie)'),
    ];
    const name = 'Humanités, littérature et philosophie';
    const found = find(subjects, name);
    expect(found.subject).toBeNull();
    expect(found.parts).toEqual(subjects);
  });
});
