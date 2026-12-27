import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { describeAlertChange } from '@features/logs/log-sentences';

import { PAUL, TestApp } from './testing';

const ALL = [
  'display.manage',
  'display.write',
  'alert.start',
  'alert.end',
  'alert.manage',
  'structure.view',
];
const TARGET = {
  id: 'd1',
  name: 'Hall',
  place: 'Bâtiment A',
  kind: 'hall',
  orientation: 'landscape',
  isOnline: true,
  isOff: false,
  lastSeenAt: '2026-12-01T08:00:00.000Z',
};
const OFFLINE = { ...TARGET, id: 'd2', name: 'Annexe', isOnline: false };
const PAGE = {
  id: 'p1',
  layout: 'one',
  seconds: 15,
  moment: 'always',
  fromMinute: null,
  untilMinute: null,
  panels: [{ id: 'n1', kind: 'messages', settings: {} }],
};
const DISPLAY = {
  ...TARGET,
  roomId: null,
  theme: 'light',
  darkFromMinute: null,
  darkUntilMinute: null,
  academy: null,
  isStill: false,
  showsTeachers: false,
  onFromMinute: null,
  onUntilMinute: null,
  version: 3,
  pages: [PAGE],
  power: { isOff: false, reason: null },
};
const PREVIEW = {
  zone: 'Europe/Paris',
  release: '1',
  school: { name: 'Lycée', logo: null },
  display: { ...DISPLAY },
  isOff: false,
  weekKind: null,
  moment: null,
  pages: [{ ...PAGE, panels: [{ id: 'n1', kind: 'messages', messages: [] }] }],
  door: null,
  messages: { header: [], page: [], urgent: null },
};
const MODEL = {
  id: 'm1',
  kind: 'evacuate',
  name: 'Évacuer',
  heading: 'Évacuez par la sortie la plus proche',
  text: null,
  icon: 'warning',
  color: 'red',
  minutes: null,
  version: 1,
  displayIds: ['d1', 'd2'],
};
const RUNNING = {
  ...MODEL,
  id: 'a1',
  overHeading: 'Fin de l’alerte',
  overMinutes: 5,
  startedBy: { id: 'x', firstName: 'Jade', lastName: 'Brun' },
  startedAt: '2026-12-01T08:00:00.000Z',
  deliveries: [
    { displayId: 'd1', shownAt: '2026-12-01T08:00:05.000Z' },
    { displayId: 'd2', shownAt: null },
  ],
  keepingIds: [],
};

describe('Displays', () => {
  let app: TestApp;

  const open = async (url: string, actions = ALL, roles = ['management']) => {
    await app.answer('/api/auth/session', { ...PAUL, roles, actions });
    await TestBed.inject(Router).navigateByUrl(url);
    await app.settle();
  };
  const wait = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  beforeEach(() => (app = new TestApp()));
  afterEach(() => app.fixture.destroy());

  it('shows each part to those who can use it', async () => {
    await open('/ecrans', ['display.write', 'alert.start'], ['school_life']);
    app.http.expectNone('/api/displays');
    const messages = [
      {
        id: 'm',
        title: 'Photos',
        text: 'Jeudi',
        place: 'urgent',
        state: 'current',
        startsAt: TARGET.lastSeenAt,
        endsAt: null,
        writtenBy: { id: 'x', firstName: 'Jade', lastName: 'Brun' },
        displayIds: [],
      },
    ];
    await app.answer('/api/display-messages', { displays: [TARGET], messages });
    expect(app.text()).toContain('Photos');
    expect(app.text()).not.toContain('Relier un écran');
    await app.click('Arrêter Photos');
    await app.answer('/api/display-messages/m/stop', null);
    app.http.expectOne('/api/display-messages');
  });

  it('writes a message, with its days and those who will see it', async () => {
    await open('/ecrans', ['display.write']);
    const displays = [TARGET, OFFLINE];
    await app.answer('/api/display-messages', { displays, messages: [] });
    await app.click('Nouveau message');
    expect(app.text()).toContain('Écrivez un titre.');
    app.type('Titre', 'Portes ouvertes');
    app.type('Texte', 'a'.repeat(150));
    app.type('Premier jour', '2026-12-01');
    app.type('Dernier jour', '2026-12-02');
    await app.settle();
    expect(app.text()).toContain('Ce message est long pour le bandeau.');
    expect(app.text()).toContain('L’écran hors ligne le recevra à son retour.');
    await app.click('Le mettre sur une page à part');
    await app.click('Enregistrer le message');
    const { body } = app.http.expectOne('/api/display-messages').request;
    expect(body).toEqual({
      title: 'Portes ouvertes',
      text: 'a'.repeat(150),
      place: 'page',
      startsOn: '2026-12-01',
      startMinute: 0,
      endsOn: '2026-12-02',
      endMinute: 1080,
      displayIds: [],
    });
  });

  it('composes a page, and asks before it shows the absent teachers', async () => {
    await open('/ecrans/d1');
    await app.answer('/api/displays', [DISPLAY]);
    await app.answer('/api/rooms', []);
    await app.answer('/api/sites', []);
    await wait(450);
    await app.answer('/api/displays/d1/preview', PREVIEW);
    await app.click('Changer le panneau 1');
    [...app.element.querySelectorAll('ae-panel-picker label')]
      .find((label) =>
        label.textContent?.trim().endsWith('Professeurs absents'),
      )!
      .querySelector('input')!
      .click();
    await app.settle();
    expect(app.text()).toContain('Afficher les professeurs absents ?');
    await app.click('Afficher sur cet écran');
    await wait(450);
    const { body: drawn } = app.http.expectOne(
      '/api/displays/d1/preview',
    ).request;
    const panels = [{ kind: 'absent_teachers', settings: { span: 'today' } }];
    expect(drawn.pages[0].panels).toEqual(panels);
    await app.click('Enregistrer');
    const { body } = app.http.expectOne('/api/displays/d1').request;
    expect(body.version).toBe(3);
    expect(body.pages).toEqual([{ ...PAGE, panels }]);
  });

  it('chooses when the colours are dark, and forgets the other settings', async () => {
    await open('/ecrans/d1');
    const other = { ...DISPLAY, id: 'd2', theme: 'sun', academy: 'lyon' };
    await app.answer('/api/displays', [DISPLAY, other]);
    await app.answer('/api/rooms', []);
    await app.answer('/api/sites', []);
    const choose = async (label: string, value: string) => {
      const field = app.field(label);
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      await app.settle();
    };
    await choose('Couleurs', 'hours');
    app.type('Jusqu’à', '18:00');
    await app.settle();
    expect(app.text()).toContain('doivent durer un moment');
    await choose('Couleurs', 'sun');
    expect(app.field('Académie').value).toBe('lyon');
    await app.click('Enregistrer');
    const { body } = app.http.expectOne('/api/displays/d1').request;
    expect(body).toEqual(
      jasmine.objectContaining({
        theme: 'sun',
        academy: 'lyon',
        darkFromMinute: null,
        darkUntilMinute: null,
      }),
    );
  });

  it('never offers the absent teachers to an administrator', async () => {
    await open('/ecrans/d1', ALL, ['admin']);
    await app.answer('/api/displays', [DISPLAY]);
    await app.answer('/api/rooms', []);
    await app.answer('/api/sites', []);
    await app.click('Changer le panneau 1');
    expect(app.text()).toContain('Prochaines dates');
    expect(app.text()).not.toContain('Professeurs absents');
  });

  it('starts an alert in two gestures, also without holding a button', async () => {
    await open('/ecrans/alerte');
    const displays = [TARGET, OFFLINE];
    const state = { running: null, displays, models: [MODEL] };
    await app.answer('/api/alerts', state);
    expect(app.text()).toContain('sans les remplacer');
    await app.click('Préparer : Évacuer');
    app.http.expectNone(({ method }) => method === 'POST');
    await app.click('Je ne peux pas garder un bouton appuyé');
    app.type('Écrivez ALERTE pour confirmer', 'alert');
    await app.settle();
    expect(
      (app.button('Déclencher l’alerte') as HTMLButtonElement).disabled,
    ).toBeTrue();
    app.type('Écrivez ALERTE pour confirmer', 'alerte');
    await app.settle();
    await app.click('Déclencher l’alerte');
    const started = app.http.expectOne(({ method }) => method === 'POST');
    expect(started.request.body).toEqual({ modelId: 'm1', replaces: null });
    started.flush({ success: true, data: { id: 'a1' } });
    await app.settle();
    await app.answer('/api/alerts', { ...state, running: RUNNING });
    expect(app.text()).toContain('1 écran sur 2 montre l’alerte');
    expect(app.text()).toContain('Annexe');
    expect(app.text()).toContain('Prévenez cet endroit autrement.');
  });

  it('goes from an alert to another one, on every display of the first', async () => {
    await open('/ecrans/alerte', ['alert.start'], ['school_life']);
    const model = (kind: string, name: string) => ({
      ...MODEL,
      id: kind,
      kind,
      name,
      displayIds: ['d1'],
    });
    const models = [
      MODEL,
      model('shelter', 'Se mettre à l’abri'),
      model('drill', 'Exercice'),
    ];
    const state = { running: RUNNING, displays: [TARGET, OFFLINE], models };
    await app.answer('/api/alerts', state);
    expect(() => app.button('Préparer : Évacuer')).toThrow();
    expect(() => app.button('Préparer : Exercice')).toThrow();
    await app.click('Préparer : Se mettre à l’abri');
    expect(app.text()).toContain('2 écrans vont montrer ce message');
    await app.click('Je ne peux pas garder un bouton appuyé');
    app.type('Écrivez ALERTE pour confirmer', 'ALERTE');
    await app.settle();
    await app.click('Déclencher l’alerte');
    const { request } = app.http.expectOne(({ method }) => method === 'POST');
    expect(request.body).toEqual({ modelId: 'shelter', replaces: 'a1' });
  });

  it('turns the displays on and off by hand', async () => {
    await open('/ecrans', ['display.manage']);
    const closed = {
      ...DISPLAY,
      id: 'd2',
      name: 'Annexe',
      power: { isOff: true, reason: 'holidays' },
    };
    await app.answer('/api/displays', [DISPLAY, closed]);
    expect(app.text()).toContain('Éteint : établissement fermé');
    await app.click('Allumer Annexe');
    const { request } = app.http.expectOne('/api/displays/power');
    expect(request.body).toEqual({ displayIds: ['d2'], power: 'on' });
  });

  it('tells the school life that only the management ends an alert', async () => {
    await open('/ecrans/alerte', ['alert.start'], ['school_life']);
    const state = { running: RUNNING, displays: [TARGET], models: [MODEL] };
    await app.answer('/api/alerts', state);
    expect(app.text()).toContain('Seule la direction peut mettre fin');
    expect(() => app.button('Mettre fin à l’alerte')).toThrow();
  });

  it('never saves an alert without an order or a display', async () => {
    await open('/ecrans/alerte/reglages');
    const models = [{ ...MODEL, displayIds: [] }];
    const displays = [TARGET];
    await app.answer('/api/alert-models', { running: null, displays, models });
    expect(app.text()).toContain('Choisissez au moins un écran.');
    app.type('Consigne', '');
    await app.settle();
    expect(app.text()).toContain('Écrivez une consigne.');
    app.type('Consigne', 'a'.repeat(50));
    await app.settle();
    expect(app.text()).toContain('Consigne trop longue.');
  });

  it('always names the displays of an intrusion, even a single one', async () => {
    await open('/ecrans/alerte/reglages');
    const models = [{ ...MODEL, kind: 'intrusion', displayIds: ['d1'] }];
    const displays = [TARGET, OFFLINE];
    await app.answer('/api/alert-models', { running: null, displays, models });
    expect(app.text()).toContain('Cette alerte s’affichera ici : Hall.');
  });

  it('writes in the log what an alert was before', () => {
    const { name, heading, text, icon, color, minutes } = MODEL;
    const former = { name, heading, text, icon, color, minutes, displays: [] };
    const next = { ...former, heading: 'Sortez', displays: ['Hall'] };
    const detail = `${JSON.stringify(former)} → ${JSON.stringify(next)}`;
    expect(describeAlertChange(detail)).toBe(
      'Alerte « Évacuer » modifiée, consigne « Évacuez par la sortie la plus proche » devenu « Sortez », écrans «  » devenu « Hall »',
    );
    expect(describeAlertChange(`null → ${JSON.stringify(next)}`)).toBe(
      'Alerte « Évacuer » ajoutée',
    );
    expect(describeAlertChange('something else')).toContain('Alerte');
  });
});
