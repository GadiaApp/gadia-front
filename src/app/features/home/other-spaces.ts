import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { AeActions, AeBanner, AeButton } from '@gadia/aether-ui';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Elsewhere, Session } from '@core/session';
import { SPACE_NAMES } from '@shared/roles';
import { listed } from '@shared/texts';

/**
 * Spaces of the person that this way in does not open: a teacher who comes from the provider may
 * need their Gadia account to see their children.
 */
@Component({
  selector: 'gadia-other-spaces',
  imports: [AeActions, AeBanner, AeButton],
  template: `
    @for (space of spaces(); track space.role) {
      <ae-banner [heading]="space.heading">
        {{ space.text }}
        @if (space.isOpen) {
          <button
            aeActions
            aeButton
            size="sm"
            [loading]="isLeaving()"
            (click)="leave()"
          >
            Se connecter autrement
          </button>
        }
      </ae-banner>
    }
    @if (problem()) {
      <ae-banner tone="danger">{{ problem() }}</ae-banner>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OtherSpaces {
  private readonly session = inject(Session);
  protected readonly isLeaving = signal(false);
  protected readonly problem = signal('');
  protected readonly spaces = computed(() =>
    this.session.elsewhere().map((space) => describe(space)),
  );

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

function describe({ role, isGadiaAllowed, providers, message }: Elsewhere) {
  const name = SPACE_NAMES[role];
  const ways = [
    ...(isGadiaAllowed ? ['votre compte Gadia'] : []),
    ...providers.map((provider) => provider.name),
  ];
  if (!ways.length)
    return {
      role,
      isOpen: false,
      heading: `L’espace ${name} est fermé`,
      text: message ?? 'Votre établissement ne l’ouvre pas pour l’instant.',
    };
  return {
    role,
    isOpen: true,
    heading: `L’espace ${name} s’ouvre autrement`,
    text: `Pour le voir, connectez-vous avec ${listed(ways)}.`,
  };
}
