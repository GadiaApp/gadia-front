import { EntryDrawer } from './entry-drawer';
import { IncidentDrawer } from './incident-drawer';
import { MeasureDrawer } from './measure-drawer';
import { PlanDrawer, readAdjustments } from './plan-drawer';
import { PronounceDialog } from './pronounce-dialog';
import { measureOf, NINA, RecordTest } from './testing';

describe('A punishment', () => {
  it('asks for the hours of a detention, and names the lesson', () => {
    const test = new RecordTest(MeasureDrawer, {
      inputs: { pupil: NINA, lessonId: 'maths' },
    });
    test.type('Motif', 'Bavardages');
    test.type('Punition', 'detention');
    test.answer('/api/rooms', [
      { id: 'r12', name: 'Salle 12', isActive: true },
      { id: 'old', name: 'Ancienne', isActive: false },
    ]);
    test.answer('/api/schedules/choices', { teachers: [] });
    expect(test.text()).not.toContain('Ancienne');
    test.click('Donner cette punition');
    test.http.expectNone('/api/punishments');
    test.type('Jour', '2027-03-10');
    test.type('De', '17:00');
    test.type('À', '18:00');
    test.type('Salle', 'r12');
    test.click('Donner cette punition');
    const { body } = test.sent('/api/punishments');
    expect(body).toEqual(
      jasmine.objectContaining({
        pupilId: 'nina',
        occurrenceId: 'maths',
        type: 'detention',
        startsOn: '2027-03-10',
        endsOn: null,
        startMinute: 1020,
        endMinute: 1080,
        roomId: 'r12',
        supervisorId: null,
        publication: 'usual',
      }),
    );
  });

  it('is held back by the school life only', () => {
    const teacher = new RecordTest(MeasureDrawer, { inputs: { pupil: NINA } });
    expect(teacher.text()).not.toContain('La famille le lira');
    teacher.fixture.destroy();
  });

  it('keeps its version when it is corrected', () => {
    const test = new RecordTest(MeasureDrawer, {
      inputs: { measure: measureOf() },
    });
    test.type('Motif', 'Insolence');
    test.click('Enregistrer');
    const { method, body } = test.sent('/api/measures/work');
    expect(method).toBe('PUT');
    expect(body).toEqual(
      jasmine.objectContaining({ version: 3, reason: 'Insolence' }),
    );
  });
});

describe('A sanction', () => {
  it('is prepared with its days, and without its days when suspended', () => {
    const test = new RecordTest(MeasureDrawer, {
      inputs: { pupil: NINA, decision: true, incidentId: 'fight' },
    });
    test.type('Motif', 'Violence');
    test.type('Mesure', 'school_exclusion');
    test.click('Préparer');
    test.http.expectNone('/api/sanctions');
    test.type('Premier jour', '2027-03-10');
    test.type('Dernier jour', '2027-03-12');
    test.click('Préparer');
    const { body } = test.sent('/api/sanctions');
    expect(body).toEqual(
      jasmine.objectContaining({
        type: 'school_exclusion',
        incidentId: 'fight',
        startsOn: '2027-03-10',
        endsOn: '2027-03-12',
        suspendedUntil: null,
        heardOn: null,
      }),
    );
  });

  it('is not decided before the pupil was heard', () => {
    const type = 'warning' as const;
    const test = new RecordTest(PronounceDialog, {
      inputs: { measure: measureOf({ type, state: 'prepared' }) },
    });
    expect(test.text()).toContain('pas encore été entendu');
    const measure = measureOf({
      type,
      state: 'prepared',
      heardOn: '2027-03-02',
    });
    test.fixture.componentRef.setInput('measure', measure);
    test.fixture.detectChanges();
    test.click('Décider cette sanction');
    const { body } = test.sent('/api/measures/work/pronouncement');
    expect(body).toEqual({
      version: 3,
      decidedBy: 'head',
      publication: 'usual',
    });
  });
});

describe('A word to the families', () => {
  it('goes to every pupil of a class', () => {
    const test = new RecordTest(EntryDrawer, { actions: ['record.handle'] });
    test.answer('/api/records/groups', {
      groups: [{ id: 'b', name: '2de B' }],
    });
    const group = [
      ...document.querySelectorAll<HTMLInputElement>('input[type=radio]'),
    ].find((one) => one.closest('label')?.textContent?.includes('Une classe'))!;
    group.click();
    test.fixture.detectChanges();
    test.type('Classe ou groupe', 'b');
    test.answer('/api/records/groups/b/pupils', {
      pupils: [NINA, { ...NINA, id: 'leo' }],
    });
    test.type('Message', 'Sortie jeudi');
    test.click('Enregistrer');
    const { body } = test.sent('/api/notebook-entries');
    expect(body).toEqual({
      pupilIds: ['nina', 'leo'],
      kind: 'remark',
      text: 'Sortie jeudi',
      needsSignature: true,
      publication: 'usual',
    });
  });
});

describe('A report', () => {
  it('starts with the pupil of the lesson, and only offers current kinds', () => {
    const test = new RecordTest(IncidentDrawer, {
      inputs: { pupil: NINA, lesson: { id: 'maths' } },
    });
    test.answer('/api/record-settings', {
      publicationMinute: 1080,
      kinds: [
        { id: 'violence', name: 'Violence', isWithdrawn: false },
        { id: 'old', name: 'Ancien type', isWithdrawn: true },
      ],
    });
    expect(test.text()).not.toContain('Ancien type');
    test.type('Type d’incident', 'violence');
    test.type('Ce qui s’est passé', 'Une bagarre');
    test.click('Signaler');
    const { body } = test.sent('/api/incidents');
    expect(body).toEqual(
      jasmine.objectContaining({
        kindId: 'violence',
        facts: 'Une bagarre',
        people: [{ pupilId: 'nina', part: 'author' }],
        occurrenceId: 'maths',
      }),
    );
  });
});

describe('Adjustments', () => {
  it('are read one on each line, without their dash', () => {
    expect(readAdjustments('- Un tiers temps\n\n • Police 14 \n')).toEqual([
      'Un tiers temps',
      'Police 14',
    ]);
  });

  it('are kept without the agreement of the family', () => {
    const plan = {
      id: 'pap',
      version: 2,
      type: 'pap' as const,
      pupil: NINA,
      startsOn: '2026-09-01',
      endsOn: '2027-07-03',
      agreedOn: null,
      adjustments: ['Un tiers temps'],
      isOver: false,
    };
    const test = new RecordTest(PlanDrawer, { inputs: { plan } });
    test.type('Aménagements', 'Un tiers temps\nPlace au premier rang');
    test.click('Enregistrer');
    const { body } = test.sent('/api/support-plans/pap');
    expect(body).toEqual({
      version: 2,
      type: 'pap',
      startsOn: '2026-09-01',
      endsOn: '2027-07-03',
      agreedOn: null,
      adjustments: ['Un tiers temps', 'Place au premier rang'],
    });
  });
});
