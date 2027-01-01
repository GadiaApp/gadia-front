import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp, useComputer } from './testing';

const JADE = {
  ...PAUL,
  login: 'jade.brun',
  firstName: 'Jade',
  lastName: 'Brun',
  roles: ['management'],
  actions: ['structure.view', 'pupil.enrol'],
};
const NEXT = {
  id: 'next',
  name: '2027-2028',
  startsOn: '2027-09-01',
  endsOn: '2028-08-31',
  state: 'upcoming',
};
const NOW = {
  id: 'now',
  name: '2026-2027',
  startsOn: '2026-09-01',
  endsOn: '2027-08-31',
  state: 'current',
};
const LEVELS = [
  { id: 'l2', name: 'Seconde', shortName: null },
  { id: 'l1', name: 'Première', shortName: '1RE' },
];
const training = (id: string, name: string, hasElectives: boolean) => ({
  id,
  levelId: 'l1',
  name,
  shortName: null,
  hasElectives,
  isDefault: hasElectives,
  nextId: null,
});
const TRAININGS = [
  training('g', 'Générale', true),
  training('s', 'STI2D', false),
];
const pupil = (id: string, lastName: string, trainingId: string) => ({
  id,
  firstName: 'Lou',
  lastName,
  levelId: 'l1',
  training: {
    id: trainingId,
    hasElectives: trainingId === 'g',
    isGuessed: trainingId === 'g',
  },
  formerClass: { id: 'c1', name: '2de A', levelId: 'l2' },
  nextClass: null,
  optionIds: [],
  choice: null,
});

describe('Trainings of the pupils', () => {
  let app: TestApp;

  beforeEach(async () => {
    useComputer();
    app = new TestApp();
    await app.answer('/api/auth/session', JADE);
    await TestBed.inject(Router).navigateByUrl(
      '/annee/preparer/groupes/voeux?annee=next&niveau=l1',
    );
    await app.answer('/api/years', [NEXT, NOW]);
    await app.answer('/api/levels', LEVELS);
    await app.answer('/api/subjects', []);
    await app.answer('/api/trainings', TRAININGS);
    await app.answer('/api/years/next/choices', [
      pupil('u1', 'Colin', 'g'),
      pupil('u2', 'Denis', 's'),
    ]);
  });
  afterEach(() => {
    app.http.verify();
    app.element.remove();
  });

  it('never says that a pupil of a technological series lacks a wish', () => {
    expect(app.text()).toContain('Sans vœu, 1');
    expect(app.text()).toContain('Générale, par défaut');
  });

  it('gives no speciality in a technological series', async () => {
    await app.click('Modifier les vœux de Denis Lou');
    expect(app.text()).toContain(
      'Un élève coché est dans une formation qui ne choisit pas de spécialités.',
    );
  });

  it('notes the training of the ticked pupils at once', async () => {
    await app.click('Modifier les vœux de Colin Lou');
    const pick = (label: string) =>
      [...app.element.querySelectorAll('label')]
        .find((one) => one.textContent?.trim().startsWith(label))!
        .click();
    pick('Formation');
    await app.settle();
    pick('STI2D');
    await app.settle();
    const { request } = app.http.expectOne('/api/years/next/pupil-trainings');
    expect(request.body).toEqual({ pupilIds: ['u1'], trainingId: 's' });
  });

  it('lets go a pupil who does not come back, at the end of this year', async () => {
    await app.click('Modifier les vœux de Denis Lou');
    await app.click('Ne revient pas à la rentrée');
    await app.click('Enregistrer le départ');
    const { request } = app.http.expectOne('/api/departures');
    expect(request.body).toEqual({ pupilIds: ['u2'], lastDay: '2027-08-31' });
  });
});
