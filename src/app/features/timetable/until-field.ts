import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  signal,
} from '@angular/core';
import { AeField, AeInput, AeSegmentedControl } from '@gadia/aether-ui';

const HOW_LONG = [
  { value: false, label: 'Ce cours seulement' },
  { value: true, label: 'Jusqu’à une date' },
];

/**
 * How long a change lasts: one lesson, or the same one every week until a day. Empty while the day
 * is not chosen yet.
 */
@Component({
  selector: 'gadia-until-field',
  imports: [AeField, AeInput, AeSegmentedControl],
  template: `
    <ae-segmented-control
      [label]="label()"
      [options]="howLong"
      [value]="isLong()"
      (valueChange)="choose(!!$event)"
    />
    @if (isLong()) {
      <ae-field
        label="Dernier jour"
        help="Le même cours change chaque semaine. Ceux où c’est impossible restent comme avant, et vous en aurez la liste."
      >
        <input
          #last
          aeInput
          type="date"
          [min]="from()"
          [value]="until() ?? ''"
          (input)="until.set(last.value)"
        />
      </ae-field>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
})
export class UntilField {
  protected readonly howLong = HOW_LONG;
  protected readonly isLong = signal(false);

  readonly label = input('Durée du changement');

  /** The day of the lesson */
  readonly from = input.required<string>();

  /** Undefined for this lesson only */
  readonly until = model<string>();
  readonly isReady = computed(
    () => !this.isLong() || (this.until() ?? '') >= this.from(),
  );

  protected choose(isLong: boolean) {
    this.isLong.set(isLong);
    this.until.set(isLong ? '' : undefined);
  }
}
