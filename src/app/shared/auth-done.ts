import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AeIcon, IconName } from '@gadia/aether-ui';

/** Large sign above the title of a step that has just ended */
@Component({
  selector: 'gadia-auth-done',
  imports: [AeIcon],
  template: `<ae-icon
    weight="fill"
    size="lg"
    [name]="icon()"
    [class]="icon() === 'check-circle' ? 'text-success' : 'text-accent'"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthDone {
  readonly icon = input<IconName>('check-circle');
}
