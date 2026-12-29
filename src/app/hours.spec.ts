import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp } from './testing';

const MANAGER = {
  ...PAUL,
  roles: ['management'],
  actions: ['structure.view', 'structure.manage', 'timetable.build'],
};
const YEAR = {
  id: 'y1',
  name: '2026-2027',
  startsOn: '2026-09-01',
  endsOn: '2027-07-04',
  state: 'current',
};
const hour = (startMinute: number) => ({
  weekday: 1,
  startMinute,
  endMinute: startMinute + 55,
  countedMinutes: 60,
  hasBreakAfter: false,
  hasRecessAfter: false,
  canStartInside: false,
});
const URL = '/api/years/y1/slots';

describe('The hours of a school', () => {
  let app: TestApp;

  beforeEach(async () => {
    app = new TestApp();
    await app.answer('/api/auth/session', MANAGER);
    await TestBed.inject(Router).navigateByUrl('/emploi-du-temps/horaires');
    await app.settle();
    await app.answer('/api/years', [YEAR]);
    const slots = [hour(480), hour(540)];
    await app.answer(URL, {
      version: 3,
      stepsPerHour: 1,
      insideStarts: 'uneven',
      slots,
      steps: slots,
    });
  });
  afterEach(() => app.element.remove());

  const text = () => app.text().replace(/\u00a0/g, ' ');
  const tick = async (label: string) => {
    [...app.element.querySelectorAll<HTMLElement>('label')]
      .find((one) =>
        one.textContent!.replace(/\s+/g, ' ').trim().startsWith(label),
      )!
      .click();
    await app.settle();
  };

  it('are cut in halves, with the hours where a lesson can start inside', async () => {
    expect(text()).not.toContain('commencer au milieu');
    await tick('Des demi-heures');
    expect(text()).toContain('Un cours dure 30 min, 1 h et 1 h 30');
    await tick('De 9');
    await app.click('Enregistrer les horaires');
    const sent = app.http.expectOne(URL);
    expect(sent.request.body).toEqual({
      version: 3,
      stepsPerHour: 2,
      insideStarts: 'uneven',
      acceptsUnplaced: false,
      slots: [hour(480), { ...hour(540), canStartInside: true }],
    });
    sent.flush(
      {
        success: false,
        error: {
          status: 409,
          code: 'E_LESSONS_TOO_FINE',
          message: '',
          count: 2,
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await app.settle();
    expect(text()).toContain('Changez d’abord leur durée dans « Séances ».');
  });

  it('need no exception once any lesson can start inside', async () => {
    await tick('Des demi-heures');
    expect(text()).toContain('De 9 h à 9 h 55');
    await tick('Toujours');
    expect(text()).not.toContain('De 9 h à 9 h 55');
    await app.click('Enregistrer les horaires');
    const { request } = app.http.expectOne(URL);
    expect(request.body.insideStarts).toBe('always');
    await app.click('Annuler les changements');
    await tick('Des demi-heures');
    expect(text()).toContain('De 9 h à 9 h 55');
  });
});
