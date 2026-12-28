import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { AeLink } from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { formatMoment } from '@shared/dates';
import { nameOf } from '@shared/person-name';

import { writePeriod } from '../family/family-texts';

export type FamilyMessage =
  Response<'absence_statements.index'>['statements'][number];

/**
 * What the guardians have written about an absence, each one under their name. Only the school life
 * and the management read it.
 */
@Component({
  selector: 'gadia-family-messages',
  imports: [AeLink],
  template: `
    <ul class="flex flex-col gap-3">
      @for (one of latestFirst(); track one.id) {
        <li class="ae-card flex flex-col gap-1 p-3">
          <p class="ae-ui">
            <strong>{{ nameOf(one.author) }}</strong>&ngsp;<span
              class="ae-small ae-muted"
              >{{ formatMoment(one.sentAt) }}</span
            >
          </p>
          @if (withPeriod()) {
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

  protected readonly nameOf = nameOf;
  protected readonly formatMoment = formatMoment;
  protected readonly writePeriod = writePeriod;
  protected readonly latestFirst = computed(() =>
    [...this.messages()].sort((one, other) =>
      other.sentAt.localeCompare(one.sentAt),
    ),
  );
}
