import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { AeBadge, AeRadioGroup } from '@gadia/aether-ui';

import { DOUBTS, Item } from './review-texts';

/**
 * A teacher or a room that a timetable names, and that Gadia does not find. One answer is enough
 * for all the lessons with this name.
 */
@Component({
  selector: 'gadia-review-name',
  imports: [AeBadge, AeRadioGroup],
  template: `
    <article class="ae-card gap-3" [class.ae-card--warning]="!choice()">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="ae-subheading">{{ question() }}</h3>
        @if (choice()) {
          <ae-badge tone="success" icon="check-circle">Réglé</ae-badge>
        } @else {
          <ae-badge tone="warning" icon="question">À décider</ae-badge>
        }
      </div>
      <p class="ae-ui ae-muted">
        {{ reason() }} {{ place() }}. Votre réponse vaut pour toutes les séances
        qui portent ce nom.
      </p>
      <ae-radio-group
        [label]="question()"
        [options]="options()"
        [value]="choice()"
        (valueChange)="chosen.emit($event)"
      />
    </article>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewName {
  readonly item = input.required<Item>();

  /** Where the name was first read */
  readonly place = input.required<string>();
  readonly choice = input.required<string | null>();
  readonly chosen = output<string | null>();

  private readonly isRoom = computed(
    () => this.item().reason?.startsWith('ROOM') ?? false,
  );
  protected readonly reason = computed(
    () => DOUBTS[this.item().reason ?? ''] ?? '',
  );
  protected readonly question = computed(() =>
    this.isRoom()
      ? `Quelle est la salle « ${this.item().label} » ?`
      : `Qui est le professeur « ${this.item().label} » ?`,
  );
  protected readonly options = computed(() => {
    const { choices = [], canCreate } = this.item().values;
    return [
      ...choices.map(({ ref, name }) => ({ value: ref, label: name })),
      ...(canCreate
        ? [{ value: 'new', label: `Créer la salle ${this.item().label}` }]
        : []),
      {
        value: 'skip',
        label: this.isRoom()
          ? 'Importer ces séances sans cette salle'
          : 'Importer ces séances sans ce professeur',
      },
    ];
  });
}
