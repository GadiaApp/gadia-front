import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { AeActions, AeBanner, AeButton } from '@gadia/aether-ui';

/** Says why a page could not be read, and tries again */
@Component({
  selector: 'gadia-load-problem',
  imports: [AeActions, AeBanner, AeButton],
  template: `
    @if (text()) {
      <ae-banner tone="danger">
        {{ text() }}
        <button aeActions aeButton size="sm" (click)="retried.emit()">
          Réessayer
        </button>
      </ae-banner>
    }
  `,
  host: { class: 'empty:hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadProblem {
  readonly text = input.required<string>();
  readonly retried = output<void>();
}
