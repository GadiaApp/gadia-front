import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AeBanner, AeButton } from '@gadia/aether-ui';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Session } from '@core/session';
import { AuthLayout } from '@shared/auth-layout';
import { nameOf } from '@shared/person-name';

import { describeProblem } from './sign-in-problems';

/**
 * For somebody who is already signed in, and whom a provider has just sent back. Another account
 * is never replaced without asking.
 */
@Component({
  selector: 'gadia-sent-back',
  imports: [AeBanner, AeButton, AuthLayout, RouterLink],
  template: `
    <gadia-auth-layout
      [heading]="
        isSomebodyElse()
          ? 'Un autre compte est déjà ouvert'
          : 'La connexion n’a pas abouti'
      "
    >
      @if (failed()) {
        <ae-banner tone="danger">{{ failed() }}</ae-banner>
      }
      @if (isSomebodyElse()) {
        <p>
          @if (name()) {
            Ce navigateur est connecté au compte de
            <strong>{{ name() }}</strong>.
          } @else {
            Quelqu’un d’autre a commencé à se connecter dans ce navigateur.
          }
          Si ce n’est pas vous, déconnectez ce compte, puis recommencez.
        </p>
        <button
          aeButton
          variant="primary"
          size="lg"
          block
          [loading]="isLeaving()"
          (click)="leave()"
        >
          Déconnecter ce compte
        </button>
      } @else if (problem(); as one) {
        <ae-banner [tone]="one.tone" [heading]="one.heading">
          {{ one.text }}
        </ae-banner>
      }
      <a aeButton size="lg" block routerLink="/">
        {{ isSomebodyElse() ? 'Garder ce compte' : 'Revenir dans Gadia' }}
      </a>
    </gadia-auth-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SentBack {
  private readonly session = inject(Session);
  readonly code = input.required<string>();

  protected readonly isSomebodyElse = computed(
    () => this.code() === 'ent-autre-compte',
  );
  protected readonly problem = computed(() => describeProblem(this.code()));
  protected readonly name = computed(() => {
    const account = this.session.account();
    return account ? nameOf(account) : '';
  });
  protected readonly isLeaving = signal(false);
  protected readonly failed = signal('');

  protected leave() {
    this.isLeaving.set(true);
    this.session.signOut('/connexion').subscribe({
      error: (failure: ApiFailure) => {
        this.isLeaving.set(false);
        this.failed.set(describeFailure(failure));
      },
    });
  }
}
