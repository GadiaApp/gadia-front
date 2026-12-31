import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AeActions, AeBanner, AeButton } from '@gadia/aether-ui';

import { ApiClient, Response } from '@core/api-client';
import { ReadNotes } from '@core/read-notes';
import { formatMoment } from '@shared/dates';

type Link = Response<'account_links.index'>['links'][number];

const RECENT_MS = 7 * 24 * 3_600_000;

/**
 * Link made in the last seven days: somebody else may have made it, with a sheet or a password
 * that they found. Without an answer, the home stays as it is: the account says the same thing.
 */
@Component({
  selector: 'gadia-link-notice',
  imports: [AeActions, AeBanner, AeButton, RouterLink],
  template: `
    @for (link of unread(); track link.id) {
      <ae-banner heading="Votre compte a été relié">
        {{ link.provider }} ouvre votre compte Gadia depuis le
        {{ formatMoment(link.linkedAt) }}. Si ce n’est pas vous, retirez ce lien
        et prévenez votre établissement.
        <a aeActions aeButton size="sm" routerLink="/compte">Voir mes liens</a>
        <button
          aeActions
          aeButton
          size="sm"
          variant="quiet"
          (click)="notes.add(link.id)"
        >
          J’ai lu
        </button>
      </ae-banner>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkNotice {
  protected readonly notes = inject(ReadNotes);
  protected readonly formatMoment = formatMoment;
  private readonly links = signal<Link[]>([]);
  protected readonly unread = computed(() =>
    this.links().filter(({ id }) => !this.notes.has(id)),
  );

  constructor() {
    const since = Date.now() - RECENT_MS;
    inject(ApiClient)
      .call('account_links.index')
      .subscribe({
        next: ({ links }) =>
          this.links.set(
            links.filter(({ linkedAt }) => Date.parse(linkedAt) > since),
          ),
        error: () => {},
      });
  }
}
