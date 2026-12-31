import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp } from './testing';

const SESSION = '/api/auth/session';
const LOGOUT = '/api/auth/logout';
const ENT = { id: 'ent', name: 'Mon ENT' };
const LINK = {
  id: 'link',
  provider: 'Mon ENT',
  linkedAt: '2026-03-09T17:05:00.000Z',
  lastUsedAt: null,
  opens: ['guardian'],
};
const PERSON = {
  id: 'sylvie',
  firstName: 'Sylvie',
  lastName: 'Colin',
  roles: ['guardian'],
  account: { login: 'sylvie.colin', status: 'active' },
  record: null,
  wards: [],
  blocked: { account: null, record: null, staffRecord: null, roles: null },
  hasSecondStep: false,
};
const WAYS = { links: [LINK], hasPassword: false, lastUnlinked: null };

describe('Accounts that a provider opens', () => {
  let app: TestApp;
  const open = async (url: string, account: object = {}) => {
    await app.answer(SESSION, { ...PAUL, ...account });
    await TestBed.inject(Router).navigateByUrl(url);
    await app.settle();
  };
  const headings = () =>
    [...app.element.querySelectorAll('h2')].map((one) =>
      one.textContent?.trim(),
    );
  const isDrawn = (name: string) => {
    try {
      return Boolean(app.button(name));
    } catch {
      return false;
    }
  };

  beforeEach(() => (app = new TestApp()));
  afterEach(() => {
    app.http.match(() => true);
    app.element.remove();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('my account', () => {
    it('stays the usual one in a school without any provider', async () => {
      await open('/compte');
      expect(headings()).toContain('Mot de passe');
      expect(headings()).not.toContain('Se connecter');
    });

    it('has no password to change when there is none', async () => {
      app.school = { ...app.school, canSendMail: true };
      app.ways = {
        ...app.ways,
        links: [LINK],
        hasPassword: false,
        canHavePassword: false,
      };
      await open('/compte');
      expect(headings()).toContain('Se connecter');
      expect(headings()).not.toContain('Mot de passe');
      expect(headings()).not.toContain('Adresse de récupération');
      expect(app.text()).toContain('Ouvre l’espace Parents.');
      expect(isDrawn('Créer un mot de passe Gadia')).toBeFalse();
    });

    it('leads to the printed code to make a password', async () => {
      app.ways = {
        ...app.ways,
        links: [LINK],
        hasPassword: false,
        canHavePassword: true,
      };
      await open('/compte');
      await app.click('Créer un mot de passe Gadia');
      await app.click('J’ai un code, continuer');
      await app.answer(LOGOUT, { provider: { name: 'x', signOutUrl: null } });
      expect(app.page.open).toHaveBeenCalledOnceWith('/activation');
    });

    it('offers the provider to somebody who has not linked it', async () => {
      app.ways = { ...app.ways, providers: [ENT] };
      await open('/compte');
      await app.click('Relier Mon ENT');
      expect(app.page.open).toHaveBeenCalledOnceWith(
        '/api/auth/providers/ent/start?returnTo=%2Fcompte',
      );
    });

    it('removes the last way in with a printed code only', async () => {
      app.ways = {
        ...app.ways,
        links: [LINK],
        hasPassword: false,
        canHavePassword: false,
      };
      await open('/compte');
      await app.click('Retirer Mon ENT, relié le 9 mars 2026');
      expect(app.text()).toContain('Vous n’aurez plus aucun moyen d’entrer');
      await app.click('Retirer le lien');
      await app.refuse('/api/account/links/link', 403, 'E_PROOF_REQUIRED', {
        needs: 'printed_code',
      });
      app.type('Code imprimé', 'ABCD-2345-EFGH');
      await app.click('Confirmer');
      const proof = app.http.expectOne('/api/auth/proof');
      expect(proof.request.body).toEqual({ printedCode: 'ABCD-2345-EFGH' });
      proof.flush({ success: true, data: null });
      await app.settle();
      app.ways = { ...app.ways, links: [] };
      await app.answer('/api/account/links/link', null);
      expect(app.text()).toContain('Lien retiré.');
      expect(app.text()).not.toContain('Relié le');
    });

    it('says that the password still works without the link', async () => {
      app.ways = {
        ...app.ways,
        links: [LINK],
        hasPassword: true,
        canHavePassword: true,
      };
      await open('/compte');
      await app.click('Retirer Mon ENT, relié le 9 mars 2026');
      expect(app.text()).toContain('mot de passe Gadia marche toujours');
    });
  });

  describe('the page of a person', () => {
    const school = {
      roles: ['school_life'],
      actions: ['pupil.identity', 'family_account.manage'],
    };
    const show = async (person: object) => {
      await open('/personnes/sylvie', school);
      await app.answer('/api/people/sylvie', { ...PERSON, ...person });
    };

    it('removes a link, and says what ends with it', async () => {
      await show({ ways: WAYS });
      await app.click('Retirer le lien');
      expect(app.text()).toContain('Vérifiez son identité');
      const [, confirm] = [
        ...app.element.querySelectorAll<HTMLElement>('button'),
      ].filter((one) => one.textContent?.trim() === 'Retirer le lien');
      confirm.click();
      const sent = app.http.expectOne('/api/people/sylvie/account/links/link');
      expect(sent.request.method).toBe('DELETE');
      sent.flush({ success: true, data: null });
      await app.settle();
      const by = { id: 'l', firstName: 'Louise', lastName: 'Boyer' };
      const lastUnlinked = { at: '2026-03-11T09:32:00.000Z', by };
      await app.answer('/api/people/sylvie', {
        ...PERSON,
        ways: { ...WAYS, links: [], lastUnlinked },
      });
      expect(app.text()).toContain('Aucun lien avec l’ENT');
      expect(app.text()).toContain('par Louise Boyer');
    });

    it('says that a new code keeps the link', async () => {
      await show({ ways: WAYS });
      await app.click('Créer un nouveau code');
      expect(app.text()).toContain('Le lien avec l’ENT reste en place.');
    });

    it('shows no button to those who cannot manage the account', async () => {
      const blocked = { ...PERSON.blocked, account: 'E_STAFF_ACCOUNT' };
      await show({ ways: WAYS, blocked });
      expect(app.text()).toContain('Relié le 9 mars 2026');
      const list = app.element.querySelector('[aria-label="Liens avec l’ENT"]');
      expect(list?.querySelector('button')).toBeNull();
    });
  });

  describe('the home page', () => {
    it('tells how the other spaces open', async () => {
      const space = { isGadiaAllowed: true, providers: [], message: null };
      const elsewhere = [
        { ...space, role: 'guardian' },
        { ...space, role: 'teacher', isGadiaAllowed: false, message: 'Lundi.' },
      ];
      await open('/', { elsewhere });
      expect(app.text()).toContain('connectez-vous avec votre compte Gadia.');
      expect(app.text()).toContain('L’espace Professeurs est fermé');
      expect(app.text()).toContain('Lundi.');
      await app.click('Se connecter autrement');
      await app.answer(LOGOUT, { provider: { name: 'x', signOutUrl: null } });
      expect(app.page.open).toHaveBeenCalledOnceWith('/connexion');
    });

    it('warns about a new link until it is read', async () => {
      const recent = { ...LINK, linkedAt: new Date().toISOString() };
      app.ways = { ...app.ways, links: [recent, { ...LINK, id: 'old' }] };
      await open('/');
      const text = 'Votre compte a été relié';
      expect(app.text().split(text).length).toBe(2);
      await app.click('J’ai lu');
      expect(app.text()).not.toContain(text);
      expect(localStorage.getItem('gadia-read')).toContain('link');
    });

    it('writes nothing about what is read on a shared computer', async () => {
      const recent = { ...LINK, linkedAt: new Date().toISOString() };
      app.ways = { ...app.ways, links: [recent] };
      await open('/', { isShared: true });
      await app.click('J’ai lu');
      expect(localStorage.getItem('gadia-read')).toBeNull();
    });

    it('tells the management who changed the ways in', async () => {
      const actor = { id: 'k', firstName: 'Karim', lastName: 'Picard' };
      const change = {
        id: 'c',
        createdAt: '2026-03-10T15:40:00.000Z',
        actor,
        byServer: false,
        provider: null,
        space: {
          role: 'guardian',
          isGadiaAllowed: false,
          providers: ['Mon ENT'],
        },
      };
      app.signInChanges = [
        change,
        { ...change, id: 'd', space: null, provider: 'Mon ENT' },
      ];
      await open('/', { actions: ['log.read'] });
      expect(app.text()).toContain(
        'L’espace Parents s’ouvre maintenant avec Mon ENT : changé par Karim Picard',
      );
      expect(app.text()).toContain('ENT « Mon ENT » modifié par Karim Picard');
      expect(isDrawn('Voir le réglage')).toBeFalse();
      await app.click('J’ai lu');
      expect(app.text()).not.toContain('Karim Picard');
    });
  });
});
