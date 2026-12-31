import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp } from './testing';

const SESSION = '/api/auth/session';
const LINK = '/api/auth/link';
const LOGOUT = '/api/auth/logout';
const DEVICE = '/api/auth/device';
const ENT = { id: 'ent', name: 'Mon ENT' };
const OTHER = { id: 'other', name: 'Espace Cité' };
const EXIT = 'https://ent.example/logout';
const PENDING = {
  provider: ENT,
  shownName: 'Sylvie Colin',
  returnTo: '/compte',
  signOutUrl: EXIT,
};
const CLOSED = {
  role: 'pupil',
  isGadiaAllowed: false,
  providers: [],
  message: 'Il ouvrira lundi.',
};

describe('Signing in from a provider', () => {
  let app: TestApp;
  const address = () => TestBed.inject(Location).path() || '/';
  const go = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    await app.settle();
  };
  const startSignedOut = async (url: string) => {
    await app.refuse(SESSION, 401, 'E_SIGNED_OUT');
    await go(url);
  };
  const has = (name: string) =>
    [...app.element.querySelectorAll('button, a')].some(
      (one) => one.textContent?.trim() === name,
    );

  beforeEach(() => (app = new TestApp()));
  afterEach(() => {
    app.http.verify();
    app.element.remove();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('the sign-in page', () => {
    it('leaves to the provider with the page asked', async () => {
      app.methods = { isGadiaOpen: true, providers: [ENT] };
      await startSignedOut('/connexion?retour=/compte');
      expect(app.field('Identifiant')).toBeTruthy();
      await app.click('Se connecter avec Mon ENT');
      expect(app.page.open).toHaveBeenCalledOnceWith(
        '/api/auth/providers/ent/start?returnTo=%2Fcompte',
      );
    });

    it('names each provider', async () => {
      app.methods = { isGadiaOpen: true, providers: [ENT, OTHER] };
      await startSignedOut('/connexion');
      expect(has('Se connecter avec Espace Cité')).toBeTrue();
      expect(app.text()).toContain('Choisissez celui que vous utilisez déjà.');
    });

    it('keeps the form behind a link when only the administrators need it', async () => {
      app.methods = { isGadiaOpen: false, providers: [ENT] };
      await startSignedOut('/connexion');
      expect(() => app.field('Identifiant')).toThrow();
      await app.click('Se connecter avec un compte Gadia');
      expect(app.field('Identifiant')).toBeTruthy();
    });

    it('still offers the form when nothing says how to come in', async () => {
      app.methods = { isGadiaOpen: false, providers: [] };
      await startSignedOut('/connexion');
      expect(app.field('Identifiant')).toBeTruthy();
    });

    for (const [problem, text] of [
      ['ent-injoignable', 'Mon ENT ne répond pas'],
      ['ent-refuse', 'n’a pas pu vérifier la réponse'],
      ['ent-demande-expiree', 'Votre demande a expiré'],
      ['ent-compte-indisponible', 'Demandez au secrétariat'],
      ['trop-essais', 'Réessayez dans quelques minutes'],
    ])
      it(`explains ${problem}`, async () => {
        app.methods = { isGadiaOpen: true, providers: [ENT] };
        await startSignedOut(`/connexion?probleme=${problem}`);
        expect(app.text()).toContain(text);
      });

    it('does not send to a Gadia account that opens nothing', async () => {
      app.methods = { isGadiaOpen: false, providers: [ENT] };
      await startSignedOut('/connexion?probleme=ent-injoignable');
      expect(app.text()).not.toContain('Utilisez votre compte Gadia');
    });

    it('asks before another account is replaced', async () => {
      await app.answer(SESSION, PAUL);
      await go('/connexion?probleme=ent-autre-compte');
      expect(app.title()).toBe('Un autre compte est déjà ouvert');
      expect(app.text()).toContain('Paul Martin');
      await app.click('Déconnecter ce compte');
      await app.answer(LOGOUT, { provider: null });
      expect(app.page.open).toHaveBeenCalledOnceWith('/connexion');
    });

    for (const step of ['setup', 'closed', 'code'])
      it(`tells that another account is open, at the step ${step}`, async () => {
        const elsewhere = step === 'closed' ? [CLOSED] : undefined;
        await app.answer(SESSION, { step, elsewhere, firstName: 'Paul' });
        app.http.match('/api/account/mfa');
        await go('/connexion?probleme=ent-autre-compte');
        expect(app.title()).toBe('Un autre compte est déjà ouvert');
      });

    it('leaves the page when the space closes during the session', async () => {
      app.page.reload.calls.reset();
      await app.answer(SESSION, { ...PAUL, actions: ['log.read'] });
      await go('/journal');
      app.http
        .match(({ url }) => url.startsWith('/api/logs'))
        .forEach((sent) =>
          sent.flush(
            {
              success: false,
              error: { status: 403, code: 'E_SPACE_CLOSED', message: 'x' },
            },
            { status: 403, statusText: 'Refused' },
          ),
        );
      await app.settle();
      expect(app.page.reload).toHaveBeenCalled();
      app.http.match(() => true);
    });

    it('shows what the school says of a closed space', async () => {
      await app.answer(SESSION, { step: 'closed', elsewhere: [CLOSED] });
      await go('/compte');
      expect(address()).toBe('/connexion?retour=%2Fcompte');
      expect(app.title()).toBe('L’espace Élèves est fermé');
      expect(app.text()).toContain('Il ouvrira lundi.');
      await app.click('Revenir à la connexion');
      await app.answer(LOGOUT, { provider: null });
      expect(app.page.open).toHaveBeenCalledOnceWith('/connexion');
    });

    it('tells which way opens the space', async () => {
      const elsewhere = [
        { ...CLOSED, role: 'guardian', providers: [ENT], message: null },
      ];
      await app.answer(SESSION, { step: 'closed', elsewhere });
      await go('/connexion');
      expect(app.title()).toBe('L’espace Parents s’ouvre avec Mon ENT');
      expect(has('Se connecter avec Mon ENT')).toBeTrue();
      expect(has('Se connecter avec un compte Gadia')).toBeFalse();
    });
  });

  describe('linking an account', () => {
    const open = async (pending: object = PENDING) => {
      await startSignedOut('/relier');
      await app.answer(LINK, pending);
    };
    const fill = () => {
      app.type('Identifiant', 'sylvie.colin');
      app.type('Code imprimé', 'abcd-2345-efgh');
    };
    const send = async () => app.click('Relier mon compte');

    it('sends the code, then goes to the page asked', async () => {
      await open();
      expect(app.text()).toContain('Vous venez de Mon ENT : Sylvie Colin.');
      fill();
      await send();
      const sent = app.http.expectOne(LINK);
      expect(sent.request.body).toEqual({
        login: 'sylvie.colin',
        code: 'abcd-2345-efgh',
      });
      sent.flush({ success: true, data: PAUL });
      await app.settle();
      await app.answer('/api/schedules/mine', {
        schedules: [
          {
            kind: 'pupil',
            id: 'e',
            firstName: 'Émile',
            lastName: 'Colin',
            className: '2de B',
          },
        ],
      });
      expect(app.title()).toBe('Votre compte est relié');
      expect(app.text()).toContain('Émile Colin');
      expect(address()).toBe('/relier');
      await app.click('Continuer');
      expect(address()).toBe('/compte');
      app.http.match(() => true);
    });

    it('sends a password instead', async () => {
      await open({ ...PENDING, shownName: null });
      await app.click('J’ai déjà un mot de passe Gadia');
      app.type('Identifiant', 'sylvie.colin');
      app.type('Mot de passe Gadia', 'une phrase courte');
      await send();
      const { body } = app.http.expectOne(LINK).request;
      expect(body).toEqual({
        login: 'sylvie.colin',
        password: 'une phrase courte',
      });
    });

    const refuse = async (
      status: number,
      code: string,
      more: object = {},
      headers: Record<string, string> = {},
    ) => {
      const error = { status, code, message: 'Refused', ...more };
      app.http
        .expectOne(LINK)
        .flush(
          { success: false, error },
          { status, statusText: 'Refused', headers },
        );
      await app.settle();
    };

    it('says how many attempts are left, and keeps what was typed', async () => {
      await open();
      fill();
      await send();
      await refuse(401, 'E_WRONG_LINK_PROOF', { remaining: 3 });
      expect(app.text()).toContain('Il vous reste 3 essais.');
      expect(app.field('Identifiant').value).toBe('sylvie.colin');
      expect(app.field('Code imprimé').value).toBe('abcd-2345-efgh');
    });

    it('gives the day when the code ended', async () => {
      await open();
      fill();
      await send();
      const expiredAt = '2027-03-01T10:00:00.000Z';
      await refuse(401, 'E_CODE_EXPIRED', { expiredAt });
      expect(app.text()).toContain('depuis le 1er mars 2027');
    });

    it('gives the time of the next try', async () => {
      await open();
      fill();
      await send();
      await refuse(429, 'E_TOO_MANY_ATTEMPTS', {}, { 'Retry-After': '600' });
      expect(app.text()).toMatch(/Réessayez à \d+ h \d\d\./);
    });

    it('asks for the second step without losing the code', async () => {
      await open();
      fill();
      await send();
      await refuse(401, 'E_SECOND_STEP_NEEDED');
      app.type('Code de votre application', '123456');
      await send();
      const { body } = app.http.expectOne(LINK).request;
      expect(body).toEqual({
        login: 'sylvie.colin',
        code: 'abcd-2345-efgh',
        secondCode: '123456',
      });
    });

    it('does not call a code wrong when it may have worked', async () => {
      await open();
      fill();
      await send();
      await app.cut(LINK);
      await send();
      await refuse(401, 'E_WRONG_LINK_PROOF', { remaining: 3 });
      expect(app.text()).toContain('peut-être déjà relié');
    });

    it('explains an identity that opens another account', async () => {
      await open();
      fill();
      await send();
      await refuse(409, 'E_IDENTITY_TAKEN');
      expect(app.title()).toBe('Ce compte est déjà relié');
    });

    it('comes back from the provider once the other account is out', async () => {
      await app.answer(SESSION, PAUL);
      await go('/relier');
      await app.answer(LINK, PENDING);
      fill();
      await send();
      await refuse(409, 'E_SOMEBODY_ELSE');
      expect(app.text()).toContain('Paul Martin');
      await app.click('Déconnecter ce compte');
      await app.answer(LOGOUT, { provider: null });
      expect(app.page.open).toHaveBeenCalledOnceWith(
        '/api/auth/providers/ent/start?returnTo=%2Fcompte',
      );
    });

    it('forgets the person before they leave the provider', async () => {
      await open();
      await app.click('Ce n’est pas vous ?');
      await app.click('Se déconnecter de Mon ENT');
      expect(app.page.open).not.toHaveBeenCalled();
      const sent = app.http.expectOne(LINK);
      expect(sent.request.method).toBe('DELETE');
      sent.flush({ success: true, data: null });
      await app.settle();
      expect(app.page.open).toHaveBeenCalledOnceWith(EXIT);
    });

    it('tells whom to ask for a code', async () => {
      app.school = {
        ...app.school,
        contact: { phone: '05 00 00 00 00', hours: 'De 8 h à 17 h' },
      };
      await open();
      await app.click('Je n’ai pas de code');
      const phone = app.element.querySelector('a[href^="tel:"]');
      expect(phone?.getAttribute('href')).toBe('tel:0500000000');
      expect(app.text()).toContain('De 8 h à 17 h');
    });

    it('sends back to the provider when nobody waits', async () => {
      await startSignedOut('/relier');
      await app.refuse(LINK, 404, 'E_NO_PENDING_LINK');
      expect(app.title()).toBe('Revenez depuis votre ENT');
    });
  });

  describe('the personal device', () => {
    const ask = async () => {
      await app.answer(SESSION, { ...PAUL, asksDevice: true, isShared: true });
      await go('/compte');
    };
    const isPersonal = async (expected: boolean) => {
      const sent = app.http.expectOne(DEVICE);
      expect(sent.request.body).toEqual({ isPersonal: expected });
      sent.flush({ success: true, data: null });
      await app.settle();
    };
    const isWatched = () => localStorage.getItem('gadia-shared-until') !== null;

    it('is asked about before any page', async () => {
      await ask();
      expect(address()).toBe('/appareil?retour=%2Fcompte');
      expect(isWatched()).toBeTrue();
      app.element.querySelector<HTMLElement>('button[aeCard]')!.click();
      await isPersonal(true);
      expect(isWatched()).toBeFalse();
      await app.click('Entrer dans Gadia');
      expect(address()).toBe('/compte');
      app.http.match(() => true);
    });

    it('can be denied after a mistake', async () => {
      await ask();
      app.element.querySelector<HTMLElement>('button[aeCard]')!.click();
      await isPersonal(true);
      await app.click('Ce n’est pas mon appareil');
      await isPersonal(false);
      expect(app.title()).toBe('Session d’une heure');
      expect(isWatched()).toBeTrue();
    });

    it('stays shared when the question is closed', async () => {
      await ask();
      await app.click('Fermer et répondre non');
      await isPersonal(false);
      expect(isWatched()).toBeTrue();
    });

    it('lets in somebody who answers too late', async () => {
      await ask();
      await app.click('Fermer et répondre non');
      await app.refuse(DEVICE, 409, 'E_DEVICE_TOO_LATE');
      expect(address()).toBe('/compte');
      expect(isWatched()).toBeTrue();
      app.http.match(() => true);
    });
  });

  describe('leaving', () => {
    const leave = async (signOutUrl: string | null) => {
      const exit = JSON.stringify({ name: 'Mon ENT', signOutUrl });
      sessionStorage.setItem('gadia-provider-exit', exit);
      await startSignedOut('/deconnexion');
    };

    it('offers to leave the provider too, without saying that it is done', async () => {
      await leave(EXIT);
      expect(app.text()).toContain('Vous êtes encore connecté à Mon ENT.');
      await app.click('Se déconnecter aussi de Mon ENT');
      expect(app.page.open).toHaveBeenCalledOnceWith(EXIT);
      await go('/connexion');
      expect(app.text()).toContain('Vérifiez que Mon ENT vous a bien');
    });

    it('says what to do when the provider does not answer', async () => {
      await leave(null);
      expect(app.text()).toContain('fermez toutes les fenêtres du navigateur');
    });
  });
});
