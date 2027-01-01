import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { AeButton, AeLink } from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { formatMoment } from '@shared/dates';
import { nameOf } from '@shared/person-name';

import { writePeriod } from '../family/family-texts';

export type FamilyMessage =
  Response<'absence_statements.index'>['statements'][number];

/**
 * What the guardians have written about an absence, each one under their name, and what the school
 * has noted for them. Only the school life and the management read it.
 */
@Component({
  selector: 'gadia-family-messages',
  imports: [AeButton, AeLink],
  template: `
    <ul class="flex flex-col gap-3">
      @for (one of latestFirst(); track one.id) {
        <li class="ae-card flex flex-col gap-1 p-3">
          <p class="ae-ui">
            <strong>{{
              one.isFromSchool ? 'Noté par l’établissement' : nameOf(one.author)
            }}</strong>&ngsp;<span class="ae-small ae-muted"
              >{{ one.isFromSchool ? nameOf(one.author) + ', ' : ''
              }}{{ formatMoment(one.sentAt) }}</span
            >
          </p>
          @if (withPeriod() || one.isFromSchool) {
            <p class="ae-small ae-muted">{{ writePeriod(one) }}</p>
          }
          @if (one.reason) {
            <p class="ae-ui">Motif : {{ one.reason }}</p>
          }
          @if (one.text) {
            <p class="ae-ui whitespace-pre-line break-words">{{ one.text }}</p>
          }
          @if (one.hasFile) {
            <a
              aeLink
              class="ae-ui self-start"
              download
              [href]="'/api/absence-statements/' + one.id + '/file'"
              >Télécharger le document<span class="ae-sr">
                de {{ nameOf(one.author) }}</span
              ></a
            >
          }
          @if (withPeriod() && one.isFromSchool) {
            <button
              aeButton
              size="sm"
              class="self-start"
              (click)="withdrawn.emit(one)"
            >
              Retirer<span class="ae-sr">
                l’annonce : {{ writePeriod(one) }}</span
              >
            </button>
          }
        </li>
      }
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilyMessages {
  readonly messages = input.required<FamilyMessage[]>();

  /** Outside of an absence, the days it is about */
  readonly withPeriod = input(false, { transform: booleanAttribute });

  /** Only what the school has noted: the message of a parent is theirs */
  readonly withdrawn = output<FamilyMessage>();

  protected readonly nameOf = nameOf;
  protected readonly formatMoment = formatMoment;
  protected readonly writePeriod = writePeriod;
  protected readonly latestFirst = computed(() =>
    [...this.messages()].sort((one, other) =>
      other.sentAt.localeCompare(one.sentAt),
    ),
  );
}
