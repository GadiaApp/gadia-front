import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { nameOf } from '@shared/person-name';

import { PhotoFrame } from './photo-frame';

export interface Photographed {
  id: string;
  firstName: string;
  lastName: string;
  photo: string | null;

  /** What a teacher gives to the class */
  subjects?: string[];
}

/**
 * A "trombinoscope": eight photos on a line, on the screen and on paper.
 */
@Component({
  selector: 'gadia-photo-grid',
  imports: [PhotoFrame],
  template: `
    <section data-print>
      <h2 class="ae-heading hidden print:mb-4 print:block">{{ heading() }}</h2>
      <ul
        class="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4 lg:grid-cols-8 print:grid-cols-8 print:gap-x-3 print:gap-y-5"
        aria-label="Trombinoscope"
      >
        @for (person of people(); track person.id) {
          <li class="ae-ui flex min-w-0 break-inside-avoid flex-col">
            @if (canChange()) {
              <button
                type="button"
                class="cursor-pointer"
                [attr.aria-label]="'Photo de ' + nameOf(person)"
                (click)="opened.emit(person.id)"
              >
                <gadia-photo-frame [photo]="person.photo" />
              </button>
            } @else {
              <gadia-photo-frame [photo]="person.photo" />
            }
            <span class="mt-1.5 break-words uppercase">{{
              person.lastName
            }}</span>
            <span class="break-words">{{ person.firstName }}</span>
            @if (person.subjects?.length) {
              <span class="ae-small ae-muted break-words">{{
                person.subjects!.join(', ')
              }}</span>
            }
          </li>
        }
      </ul>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoGrid {
  protected readonly nameOf = nameOf;

  readonly people = input.required<Photographed[]>();

  /** Title of the sheet of paper */
  readonly heading = input.required<string>();
  readonly canChange = input(false);
  readonly opened = output<string>();
}
