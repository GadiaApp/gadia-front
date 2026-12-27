import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeFooter,
  AeModal,
  isWideScreen,
} from '@gadia/aether-ui';
import { AeNotifyBlock } from '@gadia/aether-ui/timetable';

import { DayLesson, placeOf, titleOf, tooLate } from './day-texts';

/**
 * Asks before a change that needs no other choice, and says who will be told.
 */
@Component({
  selector: 'gadia-confirm-drawer',
  imports: [AeBanner, AeButton, AeFooter, AeModal, AeNotifyBlock],
  template: `
    <ae-modal
      width="480px"
      [placement]="isWide() ? 'side' : 'center'"
      [heading]="heading()"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (problem()) {
          <ae-banner tone="danger">{{ problem() }}</ae-banner>
        }
        <p class="ae-ui">{{ text() }}</p>
        <ae-notify-block
          [people]="people()"
          [seenAt]="seenAt()"
          [(urgent)]="isUrgent"
        />
        @if (isLate()) {
          <ae-banner tone="warning">
            Les familles verront ce changement après le début du cours.
          </ae-banner>
        }
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">{{ keepLabel() }}</button>
        <button
          aeButton
          variant="primary"
          [loading]="sending()"
          (click)="confirmed.emit(isUrgent())"
        >
          {{ confirmLabel() }}
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDrawer {
  protected readonly isWide = isWideScreen();

  readonly heading = input.required<string>();
  readonly text = input.required<string>();
  readonly confirmLabel = input.required<string>();
  readonly keepLabel = input('Fermer');

  /** Missing when it is about a whole outing */
  readonly lesson = input<DayLesson>();
  readonly people = input<string, string | undefined>(
    'les élèves et leurs responsables',
    { transform: (text) => text ?? 'les élèves et leurs responsables' },
  );

  /** When families would see the change, in the evening and at the weekend */
  readonly shownAt = input<string | null>(null);
  readonly seenAt = input<string>();
  readonly sending = input(false);
  readonly problem = input('');
  readonly confirmed = output<boolean>();
  readonly closed = output<void>();

  protected readonly isUrgent = signal(false);
  protected readonly description = computed(() => {
    const lesson = this.lesson();
    return lesson && `${titleOf(lesson)}. ${placeOf(lesson)}`;
  });
  protected readonly isLate = computed(() => {
    const lesson = this.lesson();
    return !!lesson && !this.isUrgent() && tooLate(lesson, this.shownAt());
  });
}
