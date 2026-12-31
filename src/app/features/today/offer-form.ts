import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AeBanner, AeButton, AeCheckbox, ChoiceOption } from '@gadia/aether-ui';

import { ApiClient, Response } from '@core/api-client';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { absentOf, DayLesson } from './day-texts';

export type Offer = Response<'substitution_offers.day'>['offers'][number];

/**
 * Asks several free teachers whether they can take a lesson. The first one who accepts has it: the
 * families then see the change without anything else to do.
 */
@Component({
  selector: 'gadia-offer-form',
  imports: [AeBanner, AeButton, AeCheckbox],
  template: `
    @if (change.problem()) {
      <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
    }
    @if (offer(); as known) {
      <ae-banner heading="Ce cours est déjà proposé">
        {{ describe(known) }} Une nouvelle proposition remplace celle-ci.
      </ae-banner>
      <div>
        <button
          aeButton
          size="sm"
          [loading]="change.sending()"
          (click)="withdraw()"
        >
          Retirer la proposition
        </button>
      </div>
    }
    <p class="ae-ui ae-muted">
      Le premier qui accepte a le cours, et les familles voient le remplacement
      aussitôt.
    </p>
    @for (group of groups(); track group.label) {
      <section
        class="flex flex-col gap-2"
        role="group"
        [attr.aria-label]="group.label"
      >
        <h3 class="ae-ui ae-strong">{{ group.label }}</h3>
        @for (option of group.options; track option.value) {
          <ae-checkbox
            [label]="option.label"
            [hint]="option.hint"
            [value]="chosen().includes(option.value)"
            (valueChange)="choose(option.value, $event)"
          />
        }
      </section>
    }
  `,
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfferForm {
  private readonly api = inject(ApiClient);
  readonly change = injectChange();

  readonly lesson = input.required<DayLesson>();
  readonly groups =
    input.required<{ label: string; options: ChoiceOption[] }[]>();
  readonly offer = input<Offer>();
  readonly done = output<string>();

  readonly chosen = signal<string[]>([]);

  /** What the button of the drawer says */
  readonly action = computed(() =>
    this.chosen().length
      ? `Proposer à ${counted(this.chosen().length, 'professeur')}`
      : 'Choisissez des professeurs',
  );
  private readonly everybody = computed(() =>
    this.groups().flatMap(({ options }) => options.map(({ value }) => value)),
  );

  protected describe({ teachers }: Offer) {
    const waiting = teachers.filter(({ hasDeclined }) => !hasDeclined);
    return waiting.length
      ? `Sans réponse pour l’instant : ${listed(waiting.map(nameOf))}.`
      : 'Personne ne peut le prendre.';
  }

  protected choose(id: string, isChosen: boolean) {
    this.chosen.update((chosen) => [
      ...chosen.filter((one) => one !== id),
      ...(isChosen ? [id] : []),
    ]);
  }

  /** Whoever is no longer free since the list was read is not asked */
  send() {
    const lesson = this.lesson();
    const known = this.everybody();
    const teacherIds = this.chosen().filter((id) => known.includes(id));
    const body = {
      version: lesson.version,
      isUrgent: true,
      absentId: absentOf(lesson),
      teacherIds,
    };
    const count = counted(teacherIds.length, 'professeur');
    this.change.send(
      this.api.call('substitution_offers.create', {
        params: { id: lesson.id },
        body,
      }),
      () => this.done.emit(`proposé à ${count}`),
    );
  }

  protected withdraw() {
    const { id, version } = this.lesson();
    const body = { version, isUrgent: true };
    this.change.send(
      this.api.call('substitution_offers.withdraw', { params: { id }, body }),
      () => this.done.emit('proposition retirée'),
    );
  }
}
