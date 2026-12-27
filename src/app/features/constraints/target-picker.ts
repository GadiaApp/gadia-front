import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  signal,
} from '@angular/core';
import { AeCheckbox, AeSearchField } from '@gadia/aether-ui';

import { plain } from '@shared/texts';

interface Choice {
  id: string;
  name: string;
  hint: string;
}

/**
 * Chooses several people, classes, rooms or subjects. What was chosen stays so while something else is
 * looked for.
 */
@Component({
  selector: 'gadia-target-picker',
  imports: [AeCheckbox, AeSearchField],
  template: `
    <ae-search-field
      [label]="searchLabel()"
      [placeholder]="searchLabel()"
      [value]="search()"
      (valueChange)="search.set($event ?? '')"
    />
    @if (found().length > 1) {
      <ae-checkbox
        [label]="'Tout choisir (' + found().length + ')'"
        [value]="isAll()"
        (valueChange)="chooseAll($event)"
      />
    }
    <ul class="flex flex-col gap-1.5" [attr.aria-label]="label()">
      @for (one of found(); track one.id) {
        <li>
          <ae-checkbox
            [label]="one.name"
            [hint]="one.hint || undefined"
            [value]="picked().has(one.id)"
            (valueChange)="toggle([one.id], $event)"
          />
        </li>
      } @empty {
        <li class="ae-ui ae-muted">Rien de ce nom.</li>
      }
    </ul>
  `,
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TargetPicker {
  readonly label = input.required<string>();
  readonly searchLabel = input.required<string>();
  readonly targets = input.required<Choice[]>();
  readonly chosen = model<string[]>([]);

  protected readonly search = signal('');
  protected readonly found = computed(() => {
    const text = plain(this.search().trim());
    return this.targets().filter(({ name, hint }) =>
      plain(`${name} ${hint}`).includes(text),
    );
  });
  protected readonly picked = computed(() => new Set(this.chosen()));
  protected readonly isAll = computed(() =>
    this.found().every(({ id }) => this.picked().has(id)),
  );

  protected chooseAll(isIn: boolean) {
    this.toggle(
      this.found().map(({ id }) => id),
      isIn,
    );
  }

  protected toggle(ids: string[], isIn: boolean) {
    const others = this.chosen().filter((id) => !ids.includes(id));
    this.chosen.set(isIn ? [...others, ...ids] : others);
  }
}
