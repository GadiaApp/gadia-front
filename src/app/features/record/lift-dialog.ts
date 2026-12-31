import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';

import { isTemporaryExclusion, Measure, MEASURE_NAMES } from './record-texts';

/**
 * Carries out a sanction that was suspended, after another offence
 */
@Component({
  selector: 'gadia-lift-dialog',
  imports: [AeBanner, AeButton, AeField, AeFooter, AeInput, AeModal],
  template: `
    <ae-modal
      width="460px"
      placement="side"
      heading="Lever le sursis"
      [description]="names[measure().type] + ' pour ' + nameOf(measure().pupil)"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="lift"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <p class="ae-body">
          La sanction sera exécutée, et la famille verra le changement dans
          Gadia.
        </p>
        @if (needsDays()) {
          <div class="grid grid-cols-2 gap-3">
            <ae-field label="Premier jour">
              <input
                #first
                aeInput
                required
                type="date"
                [value]="from()"
                (input)="from.set(first.value)"
              />
            </ae-field>
            <ae-field label="Dernier jour">
              <input
                #last
                aeInput
                required
                type="date"
                [min]="from()"
                [value]="to()"
                (input)="to.set(last.value)"
              />
            </ae-field>
          </div>
        }
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="lift"
          variant="primary"
          [disabled]="!isReady()"
          [loading]="change.sending()"
        >
          Lever le sursis
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiftDialog {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly names = MEASURE_NAMES;
  protected readonly nameOf = nameOf;

  readonly measure = input.required<Measure>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly needsDays = computed(() =>
    isTemporaryExclusion(this.measure().type),
  );
  protected readonly isReady = computed(
    () => !this.needsDays() || (!!this.from() && this.from() <= this.to()),
  );

  protected save() {
    if (!this.isReady()) return;
    const { id, version } = this.measure();
    const days = this.needsDays()
      ? { startsOn: this.from(), endsOn: this.to() }
      : {};
    this.change.send(
      this.api.call('measures.lift', {
        params: { id },
        body: { version, ...days },
      }),
      () => this.done.emit('Sursis levé.'),
    );
  }
}
