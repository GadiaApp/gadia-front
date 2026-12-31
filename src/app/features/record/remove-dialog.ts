import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { AeBanner, AeButton, AeFooter, AeModal } from '@gadia/aether-ui';

/**
 * Asks once more before something goes away from the record of a pupil
 */
@Component({
  selector: 'gadia-remove-dialog',
  imports: [AeBanner, AeButton, AeFooter, AeModal],
  template: `
    <ae-modal
      width="440px"
      [heading]="heading()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      @if (problem(); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      }
      <p class="ae-body"><ng-content /></p>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Garder</button>
        <button
          aeButton
          variant="danger"
          [loading]="sending()"
          (click)="confirmed.emit()"
        >
          {{ verb() }}
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoveDialog {
  readonly heading = input.required<string>();
  readonly verb = input.required<string>();
  readonly problem = input('');
  readonly sending = input(false);
  readonly confirmed = output<void>();
  readonly closed = output<void>();
}
