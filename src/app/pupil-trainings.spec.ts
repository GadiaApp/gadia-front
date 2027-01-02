import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp, useComputer } from './testing';

const JADE = {
  ...PAUL,
  login: 'jade.brun',
  firstName: 'Jade',
  lastName: 'Brun',
  roles: ['management'],
  actions: ['structure.view', 'pupil.enrol', 'placement.prepare'],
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
  electiveIds: [],
  optionIds: [],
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

  const edit = async (name: string, orientations: object[] = []) => {
    await app.click(`Modifier les vœux de ${name}`);
    await app.answer('/api/years/next/orientations', orientations);
  };
  const select = async (label: string, value: string) => {
    const box = app.element.querySelector<HTMLSelectElement>(
      `[aria-label="${label}"]`,
    )!;
    box.value = value;
    box.dispatchEvent(new Event('change'));
    await app.settle();
  };
  const ask = (trainingId: string) => ({
    levelId: 'l1',
    trainingId,
    subjectIds: [],
  });

  it('writes the requests of a pupil in order', async () => {
    await edit('Colin Lou');
    expect(app.text()).toContain('Choisissez 3 spécialités pour le vœu 1.');
    await select('Formation du vœu 1', 's');
    await app.click('Enregistrer pour 1 élève');
    const { request } = app.http.expectOne('/api/years/next/orientations');
    expect(request.body).toEqual({
      stage: 'final',
      requests: [ask('s')],
      pupilIds: ['u1'],
    });
  });

  it('confirms the intentions, and only those that are not final', async () => {
    const own = {
      id: 'u1',
      intentions: [ask('s')],
      finals: [],
      decidedId: null,
    };
    await edit('Colin Lou', [own]);
    await app.click('Confirmer les intentions de 1 élève');
    const { request } = app.http.expectOne(
      '/api/years/next/orientations/confirm',
    );
    expect(request.body).toEqual({ pupilIds: ['u1'] });
  });

  it('lets go a pupil who does not come back, at the end of this year', async () => {
    await edit('Denis Lou');
    await app.click('Ne revient pas à la rentrée');
    await app.click('Enregistrer le départ');
    const { request } = app.http.expectOne('/api/departures');
    expect(request.body).toEqual({ pupilIds: ['u2'], lastDay: '2027-08-31' });
  });
});
