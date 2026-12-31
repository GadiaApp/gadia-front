import { AdjustmentsPage } from './adjustments-page';
import { ClassRecord } from './class-record';
import { DetentionsPage } from './detentions-page';
import { FamilyNotebook } from './family-notebook';
import { FollowUp } from './follow-up';
import { IncidentPage } from './incident-page';
import { MeasureLines } from './measure-lines';
import { PupilRecordPage } from './pupil-record-page';
import { entryOf, measureOf, NINA, RecordTest } from './testing';

const TEACHER = { id: 'claire', firstName: 'Claire', lastName: 'Martin' };
const INCIDENT = {
  id: 'fight',
  version: 4,
  state: 'open',
  kind: { id: 'violence', name: 'Violence' },
  author: TEACHER,
  reportedAt: '2027-03-04T09:00:00Z',
  happenedOn: '2027-03-04',
  minute: 485,
  place: 'Cour',
  facts: 'Une bagarre',
  answer: null,
  people: [{ ...NINA, part: 'author' }],
};
const DAY = '2027-03-04';

describe('Follow-up of the pupils', () => {
  it('shows a teacher what they have written, and nothing to handle', () => {
    const test = new RecordTest(FollowUp, { actions: ['record.write'] });
    test.answer('/api/records/mine', {
      incidents: [{ ...INCIDENT, state: 'handled', answer: 'Vu avec eux' }],
      measures: [measureOf()],
      entries: [entryOf({ isShown: false })],
      detentions: [],
    });
    expect(test.text()).toContain('Réponse de la vie scolaire : Vu avec eux');
    expect(test.text()).toContain('Matériel oublié');
    expect(test.has('a', 'Ouvrir')).toBeFalse();
    expect(test.has('button', 'Préparer une sanction')).toBeFalse();
    expect(test.has('button', 'Autres actions pour Nina Roussel')).toBeFalse();
  });

  it('starts with the incidents for the school life', () => {
    const test = new RecordTest(FollowUp, {
      actions: ['record.write', 'record.handle'],
    });
    test.answer('/api/incidents?state=open', {
      incidents: [INCIDENT],
      ownFamilyCount: 1,
    });
    expect(test.text()).toContain('Un collègue doit s’en occuper');
    expect(test.text()).toContain('Nina Roussel (2de B), auteur');
    test.fixture.componentRef.setInput('vue', 'suivre');
    test.fixture.detectChanges();
    test.answer('/api/measures?view=todo', { measures: [] });
    expect(test.text()).toContain('Rien à suivre');
  });
});

describe('What can be done of a measure', () => {
  const linesFor = (measure: object, actions: string[]) =>
    new RecordTest(MeasureLines, {
      inputs: { label: 'Mesures', measures: [{ ...measureOf(), ...measure }] },
      actions: actions as never,
    });

  it('is noted once the work was given back', () => {
    const test = linesFor({}, ['record.handle']);
    test.click('Rendu');
    const { body } = test.sent('/api/measures/work/outcome');
    expect(body).toEqual({ version: 3, outcome: 'done' });
  });

  it('is not noted before the day of a detention', () => {
    const detention = { type: 'detention', startMinute: 1020, endMinute: 1080 };
    const test = linesFor({ ...detention, startsOn: '2999-01-07' }, [
      'record.handle',
    ]);
    expect(test.has('button', 'Venu')).toBeFalse();
  });

  it('leaves a decision to the management', () => {
    const prepared = { type: 'warning', state: 'prepared' };
    const schoolLife = linesFor(prepared, ['record.handle']);
    expect(schoolLife.has('button', 'Décider')).toBeFalse();
    schoolLife.fixture.destroy();
  });

  it('opens a decision for the management', () => {
    const prepared = { type: 'warning', state: 'prepared' };
    const test = linesFor(prepared, ['record.handle', 'sanction.pronounce']);
    test.click('Décider');
    expect(test.text()).toContain('Décider cette sanction');
  });
});

describe('Page of an incident', () => {
  it('leaves what is typed when a punishment is given in the meantime', () => {
    const test = new RecordTest(IncidentPage, {
      inputs: { id: 'fight' },
      actions: ['record.handle'],
    });
    const read = (values: object = {}) =>
      test.answer('/api/incidents/fight', {
        ...INCIDENT,
        notes: null,
        measures: [],
        ...values,
      });
    read();
    test.type('Réponse', 'Vu avec la famille');
    test.click('Donner une punition à Nina Roussel');
    test.type('Motif', 'Violence');
    test.type('Travail à faire', 'Une lettre');
    test.click('Donner cette punition');
    test.sent('/api/punishments');
    read({ measures: [measureOf()], notes: 'Écrit par un collègue' });
    const values = [...document.querySelectorAll('textarea')].map(
      ({ value }) => value,
    );
    expect(values).toEqual(['Écrit par un collègue', 'Vu avec la famille']);
  });

  it('keeps what is typed, and closes the incident', () => {
    const test = new RecordTest(IncidentPage, {
      inputs: { id: 'fight' },
      actions: ['record.handle'],
    });
    test.answer('/api/incidents/fight', {
      ...INCIDENT,
      notes: 'Famille appelée',
      measures: [],
    });
    test.type('Réponse', 'Vu avec la famille');
    test.click('Marquer comme traité');
    const { body } = test.sent('/api/incidents/fight');
    expect(body).toEqual({
      version: 4,
      state: 'handled',
      notes: 'Famille appelée',
      answer: 'Vu avec la famille',
      people: [{ pupilId: 'nina', part: 'author' }],
    });
    test.answer('/api/incidents/fight', {
      ...INCIDENT,
      state: 'handled',
      notes: null,
      measures: [],
    });
    expect(test.has('button', 'Rouvrir')).toBeTrue();
  });
});

describe('Record of a pupil', () => {
  it('holds everything that was noted', () => {
    const test = new RecordTest(PupilRecordPage, {
      inputs: { id: 'nina' },
      actions: ['record.handle'],
    });
    const record = {
      incidents: [INCIDENT],
      measures: [measureOf()],
      entries: [entryOf()],
    };
    test.http
      .expectOne('/api/pupils/nina/record')
      .flush({ success: true, data: record });
    test.answer('/api/pupils/nina', {
      ...NINA,
      groups: [{ id: 'b', kind: 'class', name: '2de B' }],
    });
    for (const text of ['Nina Roussel', 'Une bagarre', 'Exercice 4', 'oublié'])
      expect(test.text()).toContain(text);
  });
});

describe('Detentions of a day', () => {
  const detention = {
    id: 'evening',
    version: 1,
    pupil: NINA,
    state: 'given',
    startsOn: DAY,
    startMinute: 1020,
    endMinute: 1080,
    room: null,
    supervisor: null,
    task: null,
  };

  it('note who has come', () => {
    const test = new RecordTest(DetentionsPage, { inputs: { jour: DAY } });
    const url = `/api/detentions/${DAY}`;
    test.answer(url, { detentions: [detention] });
    expect(test.text()).toContain('surveillée par la vie scolaire');
    const isPast = DAY <= new Date().toLocaleDateString('sv');
    expect(test.has('button', 'Venu')).toBe(isPast);
  });

  it('are noted when their day has come', () => {
    const jour = '2026-01-05';
    const test = new RecordTest(DetentionsPage, { inputs: { jour } });
    test.answer(`/api/detentions/${jour}`, { detentions: [detention] });
    test.click('Pas venu');
    const { body } = test.sent('/api/measures/evening/outcome');
    expect(body).toEqual({ version: 1, outcome: 'missed' });
  });
});

describe('Record of a class', () => {
  it('is only read', () => {
    const test = new RecordTest(ClassRecord, { actions: ['record.class'] });
    test.answer('/api/records/classes', {
      measures: [measureOf()],
      entries: [entryOf({ isShown: false })],
    });
    expect(test.text()).toContain('Bavardages');
    expect(document.querySelectorAll('li button').length).toBe(0);
  });
});

describe('Notebook of the family', () => {
  const measure = {
    ...measureOf(),
    isSigned: false,
    isSignedByMe: false,
  };
  const word = { ...entryOf(), isSigned: true, isSignedByMe: false };
  const childOf = (values: object = {}) => ({
    pupil: NINA,
    canSign: true,
    measures: [measure],
    entries: [],
    plans: [],
    ...values,
  });

  it('is signed by a parent, with the version that they have read', () => {
    const test = new RecordTest(FamilyNotebook, { hasChildren: true });
    test.answer('/api/family/record', { children: [childOf()] });
    test.click('J’ai lu : Devoir supplémentaire');
    const { body } = test.sent('/api/family/record/signatures');
    expect(body).toEqual({ kind: 'measure', id: 'work', version: 3 });
  });

  it('only shows a pupil that it was read', () => {
    const test = new RecordTest(FamilyNotebook);
    const child = childOf({ canSign: false, measures: [], entries: [word] });
    test.answer('/api/family/record', { children: [child] });
    expect(test.text()).toContain('Mon carnet');
    expect(test.text()).toContain('Lu par un responsable');
    expect(test.text()).not.toContain('J’ai lu');
  });
});

describe('Adjustments', () => {
  it('are read by a teacher without the plan', () => {
    const test = new RecordTest(AdjustmentsPage, {
      actions: ['support.apply'],
    });
    test.answer('/api/adjustments', {
      pupils: [{ pupil: NINA, adjustments: ['Un tiers temps'] }],
    });
    expect(test.text()).toContain('Un tiers temps');
    expect(document.querySelectorAll('button').length).toBe(0);
  });

  it('wait for the family in the list of the school life', () => {
    const test = new RecordTest(AdjustmentsPage, {
      actions: ['support.manage'],
    });
    const plan = {
      id: 'pap',
      version: 1,
      type: 'pap',
      pupil: NINA,
      startsOn: '2026-09-01',
      endsOn: '2027-07-03',
      agreedOn: null,
      adjustments: ['Un tiers temps'],
      isOver: false,
    };
    test.answer('/api/support-plans', { plans: [plan] });
    expect(test.text()).toContain('Attend l’accord de la famille');
    test.click('Effacer');
    expect(test.text()).toContain('changez plutôt sa date de fin');
  });
});
