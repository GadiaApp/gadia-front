import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { AeButton, AeFooter, AeModal } from '@gadia/aether-ui';

import { DayLesson, placeOf, titleOf } from './day-texts';
import { MoveForm } from './move-form';

/**
 * Moves a lesson, exchanges it with another one, or changes its room, from the page of the day.
 */
@Component({
  selector: 'gadia-move-drawer',
  imports: [AeButton, AeFooter, AeModal, MoveForm],
  template: `
    <ae-modal
      width="60rem"
      placement="side"
      heading="Autres choix"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <gadia-move-form
        #form
        [lesson]="lesson()"
        [shownAt]="shownAt()"
        [seenAt]="seenAt()"
        (done)="done.emit($event)"
        (retried)="retried.emit()"
      />
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          variant="primary"
          [disabled]="!form.isReady()"
          [loading]="form.change.sending()"
          (click)="form.save()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveDrawer {
  readonly lesson = input.required<DayLesson>();
  readonly shownAt = input<string | null>(null);
  readonly seenAt = input<string>();
  readonly done = output<string>();

  /** The lesson may have changed since the page was read */
  readonly retried = output<void>();
  readonly closed = output<void>();

  protected readonly description = computed(
    () => `${titleOf(this.lesson())}. ${placeOf(this.lesson())}`,
  );
}
