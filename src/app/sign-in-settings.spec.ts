import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { UnsavedWork } from '@core/unsaved-work';

import { PAUL, TestApp } from './testing';

const SETTINGS = '/api/settings/sign-in';
const PREVIEW = '/api/settings/sign-in/preview';
const PROVIDERS = '/api/settings/identity-providers';
const CHECK = `${PROVIDERS}/check`;
const KARIM = {
  ...PAUL,
  roles: ['admin'],
  actions: ['school.update', 'sign_in.adjust'],
};
const ENT = {
  id: 'ent',
  name: 'Mon ENT',
  issuer: 'https://ent.example/openid',
  clientId: 'gadia',
  isActive: true,
  isReadable: true,
  linkCount: 3,
  returnUrl: 'https://gadia.example/return',
  logoutUrl: 'https://gadia.example/logout',
  secretSavedAt: '2026-03-01T09:00:00.000Z',
  lastCheck: null,
};
const ROLES = [
  'pupil',
  'guardian',
  'teacher',
  'supervisor',
  'school_life',
  'management',
  'admin',
];
const SPACES = ROLES.map((role) => ({
  role,
  isGadiaAllowed: role !== 'teacher',
  providerIds: role === 'teacher' ? ['ent'] : [],
  message: null,
  people: 600,
  linked: 0,
}));
const choices = (changed: Record<string, object> = {}) =>
  SPACES.map(({ role, isGadiaAllowed, providerIds }) => ({
    role,
    isGadiaAllowed,
    providerIds,
    message: null,
    ...changed[role],
  }));

describe('Settings of the sign-in', () => {
  let app: TestApp;
  const open = async (
    providers: object[] = [ENT],
    spaces: object[] = SPACES,
  ) => {
    await app.answer('/api/auth/session', KARIM);
    await TestBed.inject(Router).navigateByUrl('/reglages/connexion');
    await app.settle();
    await app.answer(SETTINGS, { providers, spaces });
  };
  const space = (name: string) =>
    app.element.querySelector<HTMLElement>(`[aria-label="Espace ${name}"]`)!;
  const tick = async (name: string, way: string) => {
    const labels = [...space(name).querySelectorAll('label')];
    labels.find((one) => one.textContent?.trim() === way)!.click();
    await app.settle();
  };
  const dialog = () =>
    [...app.element.querySelectorAll('dialog')].find((one) => one.open)!;
  const press = async (name: string) => {
    [...dialog().querySelectorAll('button')]
      .find((one) => one.textContent?.trim() === name)!
      .click();
    await app.settle();
  };
  const accept = async (url: string, method: string, data: unknown = null) => {
    const sent = app.http.expectOne(
      (one) => one.url === url && one.method === method,
    );
    sent.flush({ success: true, data });
    await app.settle();
    return sent.request.body as object;
  };

  /** The page reads the settings again before each change */
  const reread = (providers: object[] = [ENT], spaces: object[] = SPACES) =>
    app.answer(SETTINGS, { providers, spaces });

  beforeEach(() => (app = new TestApp()));
  afterEach(() => {
    app.http.verify();
    app.element.remove();
    localStorage.clear();
  });

  it('is refused to those who only change the name of the school', async () => {
    const actions = ['school.update'];
    await app.answer('/api/auth/session', { ...KARIM, actions });
    await TestBed.inject(Router).navigateByUrl('/reglages/connexion');
    await app.settle();
    expect(app.title()).toBe('Accès refusé');
  });

  describe('a provider', () => {
    const fill = () => {
      app.type('Nom affiché', 'Mon ENT');
      app.type('Adresse de l’ENT', ENT.issuer);
      app.type('Identifiant donné par l’ENT', 'gadia');
    };

    it('is added, then shows the addresses to give', async () => {
      await open([]);
      await app.click('Ajouter un ENT');
      fill();
      await app.click('Enregistrer l’ENT');
      expect(app.text()).toContain('Collez le secret.');
      app.type('Secret', 'secret');
      await app.click('Enregistrer l’ENT');
      const body = await accept(PROVIDERS, 'POST', { id: 'ent' });
      expect(body).toEqual({
        name: 'Mon ENT',
        issuer: ENT.issuer,
        clientId: 'gadia',
        clientSecret: 'secret',
      });
      const added = { ...ENT, isActive: false };
      await app.answer(SETTINGS, { providers: [added], spaces: SPACES });
      app.page.copy.and.resolveTo(true);
      await app.click('Copier l’adresse de retour');
      expect(app.page.copy).toHaveBeenCalledOnceWith(ENT.returnUrl);
      expect(app.text()).toContain('enregistré le 1er mars 2026');
    });

    it('is tried without sending the saved secret back', async () => {
      await open();
      await app.click('Modifier Mon ENT');
      await app.click('Essayer');
      const body = await accept(CHECK, 'POST', { outcome: 'unreachable' });
      expect(body).toEqual({
        id: 'ent',
        issuer: ENT.issuer,
        clientId: 'gadia',
      });
      await app.answer(SETTINGS, { providers: [ENT], spaces: SPACES });
      expect(app.text()).toContain('Rien ne répond à cette adresse.');
    });

    it('needs its secret again at another address', async () => {
      await open();
      await app.click('Modifier Mon ENT');
      app.type('Adresse de l’ENT', 'https://other.example');
      await app.settle();
      await app.click('Essayer');
      expect(app.text()).toContain('Collez le secret.');
    });

    it('does not keep the secret typed for another one', async () => {
      await open([ENT, { ...ENT, id: 'other', name: 'Espace Cité' }]);
      await app.click('Modifier Mon ENT');
      await app.click('Remplacer le secret');
      app.type('Secret', 'first');
      app.page.ask.and.returnValue(true);
      await app.click('Modifier Espace Cité');
      await app.click('Remplacer le secret');
      expect(app.field('Secret').value).toBe('');
    });

    it('is only switched off once each space has an answer', async () => {
      await open();
      await app.click('Désactiver Mon ENT');
      const confirm = [...dialog().querySelectorAll('button')].find(
        (one) => one.textContent?.trim() === 'Désactiver',
      )!;
      expect(confirm.disabled).toBeTrue();
      const label = [...dialog().querySelectorAll('label')].find(
        (one) => one.textContent?.trim() === 'Fermer l’espace',
      )!;
      label.click();
      await app.settle();
      await press('Désactiver');
      await reread();
      const body = await accept(`${PROVIDERS}/ent`, 'PUT');
      expect(body).toEqual({
        name: 'Mon ENT',
        issuer: ENT.issuer,
        clientId: 'gadia',
        isActive: false,
        instead: [{ role: 'teacher', isGadiaAllowed: false }],
      });
      await app.answer(SETTINGS, { providers: [], spaces: SPACES });
    });
  });

  describe('the spaces', () => {
    it('never let the administrators out', async () => {
      await open();
      const labels = space('Administrateur').querySelectorAll('label');
      expect([...labels].map((one) => one.textContent?.trim())).toEqual([
        'Mon ENT',
      ]);
      expect(space('Administrateur').textContent).toContain('toujours ouvert');
    });

    it('are saved together, once the effects are read', async () => {
      await open();
      await tick('Parents', 'Mon ENT');
      await tick('Parents', 'Compte Gadia');
      expect(app.text()).toContain('1 espace change');
      expect(TestBed.inject(UnsavedWork).exists()).toBeTrue();
      await app.click('Vérifier et enregistrer');
      await reread();
      const changed = { isGadiaAllowed: false, providerIds: ['ent'] };
      const spaces = choices({ guardian: changed });
      const effects = [{ role: 'guardian', losing: 0, unlinked: 412 }];
      expect(await accept(PREVIEW, 'POST', effects)).toEqual({ spaces });
      expect(dialog().textContent).toContain('412 parents n’ont pas encore');
      await press('Enregistrer');
      expect(await accept(SETTINGS, 'PUT')).toEqual({ spaces });
      const saved = SPACES.map((one) =>
        one.role === 'guardian' ? { ...one, ...changed } : one,
      );
      await app.answer(SETTINGS, { providers: [ENT], spaces: saved });
      expect(TestBed.inject(UnsavedWork).exists()).toBeFalse();
    });

    it('keep the message of a closed one only', async () => {
      await open();
      await tick('Élèves', 'Compte Gadia');
      app.type('Message pour ces personnes', ' Lundi. ');
      await app.settle();
      await app.click('Vérifier et enregistrer');
      await reread();
      const effects = [{ role: 'pupil', losing: 600, unlinked: 0 }];
      expect(await accept(PREVIEW, 'POST', effects)).toEqual({
        spaces: choices({
          pupil: { isGadiaAllowed: false, message: 'Lundi.' },
        }),
      });
      expect(dialog().textContent).toContain('L’espace Élèves se ferme.');
      await press('Revenir');
      await tick('Élèves', 'Compte Gadia');
      expect(app.text()).not.toContain('espace change');
    });

    it('keep what was chosen while the person proves who they are', async () => {
      await open();
      await tick('Parents', 'Mon ENT');
      await app.click('Vérifier et enregistrer');
      await reread();
      await app.refuse(PREVIEW, 403, 'E_PROOF_REQUIRED', { needs: 'code' });
      await press('Annuler');
      expect(app.text()).toContain('1 espace change');
      expect(app.button('Vérifier et enregistrer').ariaBusy).toBeNull();
    });

    it('keep what was chosen when a provider changes', async () => {
      await open();
      await tick('Parents', 'Mon ENT');
      await app.click('Modifier Mon ENT');
      await app.click('Enregistrer l’ENT');
      await reread();
      await accept(`${PROVIDERS}/ent`, 'PUT');
      await app.answer(SETTINGS, { providers: [ENT], spaces: SPACES });
      expect(app.text()).toContain('1 espace change');
    });

    it('do not undo what somebody else has changed since', async () => {
      await open();
      await tick('Parents', 'Mon ENT');
      await app.click('Vérifier et enregistrer');
      const closed = { isGadiaAllowed: false, message: 'Lundi.' };
      const spaces = SPACES.map((one) =>
        one.role === 'pupil' ? { ...one, ...closed } : one,
      );
      await reread([ENT], spaces);
      expect(await accept(PREVIEW, 'POST', [])).toEqual({
        spaces: choices({ pupil: closed, guardian: { providerIds: ['ent'] } }),
      });
      await press('Revenir');
    });

    it('never close by themselves after their provider is switched off', async () => {
      await open();
      await tick('Parents', 'Mon ENT');
      await tick('Parents', 'Compte Gadia');
      await app.click('Vérifier et enregistrer');
      await reread([{ ...ENT, isActive: false }]);
      await accept(PREVIEW, 'POST', []);
      expect(space('Parents').textContent).toContain('Compte Gadia');
      expect(space('Parents').textContent).not.toContain('Fermé');
      expect(app.text()).not.toContain('espace change');
    });
  });

  it('asks before what was typed for a provider is lost', async () => {
    await open([ENT, { ...ENT, id: 'other', name: 'Espace Cité' }]);
    await app.click('Modifier Mon ENT');
    app.type('Nom affiché', 'Autre nom');
    await app.settle();
    app.page.ask.and.returnValue(false);
    await app.click('Modifier Espace Cité');
    expect(app.field('Nom affiché').value).toBe('Autre nom');
  });

  it('keeps a provider on when a colleague has just switched it on', async () => {
    await open([{ ...ENT, isActive: false }]);
    await app.click('Modifier Mon ENT');
    await app.click('Enregistrer l’ENT');
    await reread();
    const body = await accept(`${PROVIDERS}/ent`, 'PUT');
    expect(body).toEqual(jasmine.objectContaining({ isActive: true }));
    await reread();
  });
});
