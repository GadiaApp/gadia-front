import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { AeBanner, AeButton } from '@gadia/aether-ui';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Session } from '@core/session';
import { AuthLayout } from '@shared/auth-layout';
import { SPACE_NAMES } from '@shared/roles';
import { listed } from '@shared/texts';

import { ProviderButtons } from './provider-buttons';

/**
 * For somebody whose account is right, but whose spaces this way in does not open: how to come in,
 * or what the school says of a closed space.
 */
@Component({
  selector: 'gadia-closed-space',
  imports: [AeBanner, AeButton, AuthLayout, ProviderButtons],
  template: `
    <gadia-auth-layout [heading]="heading()">
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      @if (openings().length) {
        <p>
          Votre établissement n’ouvre pas votre espace avec le moyen de
          connexion que vous venez d’utiliser.
        </p>
        <gadia-provider-buttons
          [providers]="providers()"
          [returnTo]="returnTo()"
        />
      } @else {
        <p>Vous ne pouvez pas y entrer pour l’instant.</p>
        @for (space of messages(); track space.role) {
          <blockquote class="border-l-4 border-border-strong py-1 pl-4">
            <p class="ae-small ae-muted">Message de l’établissement</p>
            <p>{{ space.message }}</p>
          </blockquote>
        }
      }
      <button
        aeButton
        size="lg"
        block
        [loading]="isLeaving()"
        (click)="leave()"
      >
        {{
          isGadiaAllowed()
            ? 'Se connecter avec un compte Gadia'
            : 'Revenir à la connexion'
        }}
      </button>
    </gadia-auth-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClosedSpace {
  private readonly session = inject(Session);
  readonly returnTo = input('/');

  private readonly spaces = this.session.elsewhere;
  protected readonly openings = computed(() =>
    this.spaces().filter(
      ({ isGadiaAllowed, providers }) => isGadiaAllowed || providers.length,
    ),
  );
  protected readonly isGadiaAllowed = computed(() =>
    this.openings().some(({ isGadiaAllowed }) => isGadiaAllowed),
  );
  protected readonly providers = computed(() => {
    const all = this.openings().flatMap(({ providers }) => providers);
    return [...new Map(all.map((one) => [one.id, one])).values()];
  });
  protected readonly messages = computed(() =>
    this.spaces().filter(({ message }) => message),
  );
  protected readonly heading = computed(() => {
    const [first, ...others] = this.openings();
    if (first && !others.length) {
      const ways = [
        ...first.providers.map(({ name }) => name),
        ...(first.isGadiaAllowed ? ['votre compte Gadia'] : []),
      ];
      return `L’espace ${SPACE_NAMES[first.role]} s’ouvre avec ${listed(ways)}`;
    }
    if (first) return 'Vos espaces s’ouvrent autrement';
    const [closed, ...rest] = this.spaces();
    return closed && !rest.length
      ? `L’espace ${SPACE_NAMES[closed.role]} est fermé`
      : 'Vos espaces sont fermés';
  });

  protected readonly isLeaving = signal(false);
  protected readonly problem = signal('');

  protected leave() {
    this.isLeaving.set(true);
    this.session.signOut('/connexion').subscribe({
      error: (failure: ApiFailure) => {
        this.isLeaving.set(false);
        this.problem.set(describeFailure(failure));
      },
    });
  }
}
