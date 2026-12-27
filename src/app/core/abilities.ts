import { Injectable, computed, inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';

import { Session, SignedInAccount } from './session';

export type Action = SignedInAccount['actions'][number];

export const REFUSED_PAGE = '/acces-refuse';

/**
 * What the API lets the person do, lent rights included. It only decides what is shown: the
 * API refuses by itself what is not allowed.
 */
@Injectable({ providedIn: 'root' })
export class Abilities {
  private readonly session = inject(Session);
  private readonly actions = computed(
    () => new Set(this.session.account()?.actions),
  );

  /** Only those who work at the school lend and borrow rights */
  readonly canLend = computed(() => this.session.account()?.canLend ?? false);

  /** Somebody who has lessons, as a pupil or as a teacher */
  readonly hasLessons = computed(() => this.hasRole('pupil', 'teacher'));
  readonly hasChildren = computed(() => this.hasRole('guardian'));

  can(action: Action): boolean {
    return this.actions().has(action);
  }

  /** A page can be for those who do one thing or another */
  canAny(actions: Action | Action[]): boolean {
    return [actions].flat().some((action) => this.can(action));
  }

  private hasRole(...asked: SignedInAccount['roles']) {
    const roles = this.session.account()?.roles ?? [];
    return asked.some((role) => roles.includes(role));
  }
}

/** Page that says so, while the address asked stays in the browser */
export const refuse = (router: Router) =>
  new RedirectCommand(router.parseUrl(REFUSED_PAGE), {
    skipLocationChange: true,
  });

/**
 * Opens a page to those who can do the action written in the data of its route, or one of them.
 * Without the server, only the roll calls open.
 */
export const abilityGuard: CanActivateFn = ({ data }) => {
  if (inject(Abilities).canAny(data['action'] as Action | Action[]))
    return true;
  const router = inject(Router);
  return inject(Session).isOffline()
    ? router.parseUrl('/appel')
    : refuse(router);
};

export const loanGuard: CanActivateFn = () =>
  inject(Abilities).canLend() || refuse(inject(Router));
