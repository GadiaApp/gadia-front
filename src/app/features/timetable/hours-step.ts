import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { AeBanner, AeButton, AeField, AeInput } from '@gadia/aether-ui';
import { AeNotifyBlock } from '@gadia/aether-ui/timetable';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';

import { readTime, writeTime } from '../hours/week-plan';
import { peopleOf } from '../today/day-texts';
import { OpenLesson, StepResult } from './lesson-texts';
import { writeMinute } from './schedule';

/** The API refuses the minutes in between */
const STEP = 5;

/**
 * Makes one lesson start or end at another time, on the same day.
 */
@Component({
  selector: 'gadia-hours-step',
  imports: [AeBanner, AeButton, AeField, AeInput, AeNotifyBlock],
  template: `
    @if (change.problem()) {
      <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
    }
    <p class="ae-ui">
      Le même jour, à cinq minutes près. Pour un autre moment, choisissez «
      Déplacer ou échanger ».
    </p>
    <div class="grid grid-cols-2 gap-3">
      <ae-field label="Début">
        <input
          #first
          aeInput
          type="time"
          step="300"
          [value]="from()"
          (input)="from.set(first.value)"
        />
      </ae-field>
      <ae-field label="Fin" [error]="error()">
        <input
          #last
          aeInput
          type="time"
          step="300"
          [value]="to()"
          (input)="to.set(last.value)"
        />
      </ae-field>
    </div>
    <ae-notify-block
      [people]="peopleOf([lesson()])"
      [seenAt]="seenAt()"
      [(urgent)]="isUrgent"
    />
    <button
      aeButton
      variant="primary"
      class="self-start"
      [disabled]="!hours()"
      [loading]="change.sending()"
      (click)="save()"
    >
      Changer les heures
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
})
export class HoursStep {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly peopleOf = peopleOf;

  readonly lesson = input.required<OpenLesson['lesson']>();
  readonly seenAt = input<string>();
  readonly done = output<StepResult>();

  protected readonly from = linkedSignal(() =>
    writeTime(this.lesson().startMinute),
  );
  protected readonly to = linkedSignal(() =>
    writeTime(this.lesson().endMinute),
  );
  protected readonly isUrgent = signal(false);
  private readonly typed = computed(() => ({
    startMinute: readTime(this.from()),
    endMinute: readTime(this.to()),
  }));
  protected readonly error = computed(() => {
    const { startMinute, endMinute } = this.typed();
    if (startMinute === null || endMinute === null) return undefined;
    if (endMinute <= startMinute) return 'La fin doit être après le début.';
    return startMinute % STEP || endMinute % STEP
      ? 'Choisissez des heures de 5 en 5 minutes.'
      : undefined;
  });

  /** Null until they are right, and different */
  protected readonly hours = computed(() => {
    const { startMinute, endMinute } = this.typed();
    if (startMinute === null || endMinute === null || this.error()) return null;
    const known = this.lesson();
    const isSame =
      startMinute === known.startMinute && endMinute === known.endMinute;
    return isSame ? null : { startMinute, endMinute };
  });

  protected save() {
    const hours = this.hours();
    if (!hours) return;
    const { id, version } = this.lesson();
    const body = { version, isUrgent: this.isUrgent(), ...hours };
    const { startMinute, endMinute } = hours;
    this.change.send(
      this.api.call('day_changes.change_hours', { params: { id }, body }),
      () =>
        this.done.emit({
          text: `Le cours a lieu de ${writeMinute(startMinute)} à ${writeMinute(endMinute)}.`,
          left: '',
        }),
    );
  }
}
