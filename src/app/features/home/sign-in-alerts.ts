import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AeActions, AeBanner, AeButton } from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient, Response } from '@core/api-client';
import { ReadNotes } from '@core/read-notes';
import { formatMoment } from '@shared/dates';
import { loggedName } from '@shared/person-name';
import { SPACE_NAMES } from '@shared/roles';
import { listed } from '@shared/texts';

type Change = Response<'sign_in_settings.changes'>[number];

/**
 * Who changed the ways into Gadia in the last thirty days: a false provider, added with a stolen
 * account, is seen at once. Without an answer, the home stays as it is: the log says it too.
 */
@Component({
  selector: 'gadia-sign-in-alerts',
  imports: [AeActions, AeBanner, AeButton, RouterLink],
  template: `
    @if (unread().length) {
      <ae-banner tone="warning" heading="La connexion à Gadia a changé">
        <ul class="flex flex-col gap-1">
          @for (change of unread(); track change.id) {
            <li>{{ describe(change) }}</li>
          }
        </ul>
        @if (abilities.can('sign_in.adjust')) {
          <a aeActions aeButton size="sm" routerLink="/reglages/connexion"
            >Voir le réglage</a
          >
        }
        <button
          aeActions
          aeButton
          size="sm"
          variant="quiet"
          (click)="markRead()"
        >
          J’ai lu
        </button>
      </ae-banner>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInAlerts {
  private readonly notes = inject(ReadNotes);
  protected readonly abilities = inject(Abilities);
  private readonly changes = signal<Change[]>([]);
  protected readonly unread = computed(() =>
    this.changes().filter(({ id }) => !this.notes.has(id)),
  );

  constructor() {
    inject(ApiClient)
      .call('sign_in_settings.changes')
      .subscribe({
        next: (changes) => this.changes.set(changes),
        error: () => {},
      });
  }

  protected markRead() {
    for (const { id } of this.unread()) this.notes.add(id);
  }

  protected describe({ actor, byServer, provider, space, createdAt }: Change) {
    const author = byServer ? 'depuis le serveur' : `par ${loggedName(actor)}`;
    const when = `${author}, le ${formatMoment(createdAt)}`;
    if (!space) return `ENT « ${provider} » modifié ${when}.`;
    const name = SPACE_NAMES[space.role];
    const ways = [
      ...(space.isGadiaAllowed ? ['un compte Gadia'] : []),
      ...space.providers,
    ];
    return ways.length
      ? `L’espace ${name} s’ouvre maintenant avec ${listed(ways)} : changé ${when}.`
      : `L’espace ${name} est maintenant fermé : changé ${when}.`;
  }
}
