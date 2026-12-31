import { RecordTest } from '../record/testing';
import { RecordForm } from './record-form';

const SETTINGS = {
  publicationMinute: 1080,
  kinds: [{ id: 'violence', name: 'Violence', isWithdrawn: false }],
};

describe('Settings of the pupil record', () => {
  it('choose the hour when the families read', () => {
    const test = new RecordTest(RecordForm);
    test.answer('/api/record-settings', SETTINGS);
    test.type('Les familles lisent', '05:00');
    test.click('Enregistrer cette heure');
    test.http.expectNone('/api/record-settings');
    test.type('Les familles lisent', '17:30');
    test.click('Enregistrer cette heure');
    const { method, body } = test.sent('/api/record-settings');
    expect([method, body]).toEqual(['PUT', { publicationMinute: 1050 }]);
  });

  it('rename and withdraw a kind of incident', () => {
    const test = new RecordTest(RecordForm);
    test.answer('/api/record-settings', SETTINGS);
    test.click('Renommer');
    test.type('Nom du type', 'Violence physique');
    test.click('Enregistrer');
    const { body } = test.sent('/api/incident-kinds/violence');
    expect(body).toEqual({ name: 'Violence physique' });
    test.answer('/api/record-settings', SETTINGS);
    test.click('Retirer');
    const withdrawn = test.sent('/api/incident-kinds/violence');
    expect(withdrawn.body).toEqual({ isWithdrawn: true });
  });
});
