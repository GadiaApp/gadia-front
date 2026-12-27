import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
} from '@angular/core';
import { AeAccordionItem } from '@gadia/aether-ui';

import { ShownImport } from './import-texts';
import { ItemPages } from './item-pages';
import { ReviewList } from './review-list';
import {
  describeItem,
  explainNote,
  Item,
  ItemAction,
  ItemSubject,
} from './review-texts';

/**
 * Lines that need nothing from anybody, read when the person opens them.
 */
@Component({
  selector: 'gadia-review-lines',
  imports: [AeAccordionItem, ReviewList],
  template: `
    <ae-accordion-item [heading]="heading()" (openChange)="open($event)">
      @if (isOpened()) {
        <gadia-review-list [list]="list" [lines]="lines" />
      }
    </ae-accordion-item>
    <ng-template #lines let-items>
      <ul class="flex flex-col gap-2.5 pl-6">
        @for (item of items; track item.key) {
          <li class="flex flex-col">
            <span class="ae-ui">{{ item.label }}</span>
            @for (text of describe(item); track $index) {
              <span class="ae-small ae-muted">{{ text }}</span>
            }
          </li>
        }
      </ul>
    </ng-template>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewLines {
  readonly shown = input.required<ShownImport>();
  readonly heading = input.required<string>();
  readonly action = input.required<ItemAction>();
  readonly subject = input<ItemSubject>();

  protected readonly isOpened = signal(false);
  protected readonly list = new ItemPages(() =>
    this.isOpened()
      ? {
          importId: this.shown().id,
          version: this.shown().fingerprint,
          action: this.action(),
          subject: this.subject(),
        }
      : null,
  );

  /** Stays read once it was opened */
  protected open(isOpen: boolean) {
    if (isOpen) this.isOpened.set(true);
  }

  protected describe(item: Item) {
    const isLeft = item.action === 'note' || item.action === 'held';
    return isLeft ? [explainNote(item)] : describeItem(item);
  }
}
