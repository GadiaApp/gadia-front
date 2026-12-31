import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { PROBLEM_KEY, readReturnAddress, RETURN_KEY } from './return-address';
import { Session } from './session';

type Step = ReturnType<Session['step']>;

const DEVICE_PAGE = '/appareil';

const ENTRANCES = {
  code: '/verification',
  setup: '/double-authentification',
  closed: '/connexion',
};

/**
 * Sends to the page of the present step, with the address to open at the end.
 */
function pageOf(step: Step, router: Router, target: string) {
  if (step === 'done') return router.parseUrl(target);
  const queryParams = target === '/' ? {} : { [RETURN_KEY]: target };
  const entrance = step ? ENTRANCES[step] : '/connexion';
  return router.createUrlTree([entrance], { queryParams });
}

/**
 * These guards only choose the right page: the API refuses by itself what is not allowed.
 */
export const signedInGuard: CanActivateFn = (_, { url }) => {
  const session = inject(Session);
  const step = session.step();
  if (step !== 'done') return pageOf(step, inject(Router), url);
  if (!session.asksDevice()) return true;
  return inject(Router).createUrlTree([DEVICE_PAGE], {
    queryParams: { [RETURN_KEY]: url },
  });
};

/** Asked once, before any page, to those who come from a provider */
export const deviceGuard: CanActivateFn = ({ queryParamMap }) => {
  const session = inject(Session);
  const target = readReturnAddress(queryParamMap.get(RETURN_KEY));
  const isAsked = session.step() === 'done' && session.asksDevice();
  return isAsked || pageOf(session.step(), inject(Router), target);
};

/** Opens an entrance page during some steps only */
const entranceGuard =
  (...steps: Step[]): CanActivateFn =>
  ({ queryParamMap }) => {
    const step = inject(Session).step();
    const target = readReturnAddress(queryParamMap.get(RETURN_KEY));
    return steps.includes(step) || pageOf(step, inject(Router), target);
  };

export const signedOutGuard = entranceGuard(null);

/**
 * The sign-in page also tells those who are signed in why a provider sent them back.
 */
export const signInGuard: CanActivateFn = (route, state) =>
  (route.queryParamMap.has(PROBLEM_KEY) && inject(Session).step() === 'done') ||
  entranceGuard(null, 'closed')(route, state);
export const codeGuard = entranceGuard('code');
export const setupGuard = entranceGuard('setup', 'done');
