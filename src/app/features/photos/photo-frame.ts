import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * A photo, or a grey frame of the same size. Nothing tells a missing photo from a refused one, and
 * the name is always beside it.
 */
@Component({
  selector: 'gadia-photo-frame',
  host: { class: 'block' },
  template: `
    @if (photo(); as address) {
      <img
        class="block aspect-[7/9] w-full object-cover"
        alt=""
        [src]="address"
      />
    } @else {
      <span
        class="block aspect-[7/9] w-full border border-border bg-surface-sunken"
      ></span>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoFrame {
  readonly photo = input.required<string | null>();
}
