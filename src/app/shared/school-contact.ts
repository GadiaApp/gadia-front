import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { AeIcon, AeLink } from '@gadia/aether-ui';

import { School } from '@core/school';

/**
 * How to reach the office of the school. Nothing shows when the school does not say it.
 */
@Component({
  selector: 'gadia-school-contact',
  imports: [AeIcon, AeLink],
  template: `
    @if (contact(); as one) {
      <ul class="flex flex-col gap-2" aria-label="Secrétariat">
        @if (one.phone; as phone) {
          <li class="flex items-center gap-3">
            <ae-icon name="phone" />
            <span>
              Secrétariat :
              <a aeLink class="py-2" [href]="'tel:' + dialled()">{{ phone }}</a>
            </span>
          </li>
        }
        @if (one.hours; as hours) {
          <li class="flex items-center gap-3">
            <ae-icon name="clock" />
            {{ hours }}
          </li>
        }
      </ul>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SchoolContact {
  private readonly school = inject(School);
  protected readonly contact = computed(() => {
    const contact = this.school.identity()?.contact;
    return contact?.phone || contact?.hours ? contact : null;
  });
  protected readonly dialled = computed(
    () => this.contact()?.phone?.replace(/[^\d+]/g, '') ?? '',
  );
}
