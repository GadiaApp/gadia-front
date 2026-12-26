import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeButton,
  AeLink,
  AeModal,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { ACCESS_NAMES } from '@features/person/guardian-access';
import { formatDay } from '@shared/dates';
import { FoundName } from '@shared/name-search';
import { nameOf } from '@shared/person-name';

type Guardians = Response<'pupils.show'>['guardians'];

/**
 * How to reach the guardians of a pupil, for somebody who cannot open their files. Nothing
 * changes here.
 */
@Component({
  selector: 'gadia-pupil-contacts',
  imports: [
    AeActions,
    AeBadge,
    AeBanner,
    AeButton,
    AeLink,
    AeModal,
    AeSkeletonRows,
  ],
  template: `
    <ae-modal
      class="gadia-panel"
      [heading]="nameOf(pupil())"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <h3 class="ae-subheading">Responsables</h3>
      @if (problem()) {
        <ae-banner tone="danger">
          {{ problem() }}
          <button aeActions aeButton size="sm" (click)="load()">
            Réessayer
          </button>
        </ae-banner>
      } @else if (guardians(); as people) {
        <ul class="flex flex-col gap-5 pt-3" aria-label="Responsables">
          @for (one of people; track one.id) {
            <li class="flex flex-col items-start gap-1">
              <strong>{{ nameOf(one) }}</strong>
              @if (one.access; as access) {
                <ae-badge [tone]="access === 'none' ? 'danger' : 'neutral'">{{
                  names[access]
                }}</ae-badge>
              }
              @if (one.next; as next) {
                <span
                  >À partir du {{ formatDay(next.from) }} :
                  {{ names[next.access] }}</span
                >
              }
              @if (one.isContactHidden) {
                <span class="ae-muted">Coordonnées masquées</span>
              } @else {
                @if (one.phone; as phone) {
                  <a aeLink class="py-1" [href]="'tel:' + phone">{{ phone }}</a>
                }
                @if (one.contactEmail; as email) {
                  <a aeLink class="py-1 break-all" [href]="'mailto:' + email">{{
                    email
                  }}</a>
                }
                <span class="whitespace-pre-line">{{ one.postalAddress }}</span>
                @if (!one.phone && !one.contactEmail && !one.postalAddress) {
                  <span class="ae-muted">Aucune coordonnée enregistrée.</span>
                }
              }
            </li>
          } @empty {
            <li class="ae-muted">Aucun responsable.</li>
          }
        </ul>
      } @else {
        <ae-skeleton-rows [rows]="3" />
      }
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilContacts implements OnInit {
  private readonly api = inject(ApiClient);

  readonly pupil = input.required<FoundName>();
  readonly closed = output<void>();

  protected readonly names = ACCESS_NAMES;
  protected readonly nameOf = nameOf;
  protected readonly formatDay = formatDay;

  /** Null until the first answer */
  protected readonly guardians = signal<Guardians>(null);
  protected readonly problem = signal('');

  ngOnInit() {
    this.load();
  }

  protected load() {
    this.problem.set('');
    const params = { id: this.pupil().id };
    this.api.call('pupils.show', { params }).subscribe({
      next: ({ guardians }) => this.guardians.set(guardians ?? []),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
