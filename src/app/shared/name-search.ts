import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { AeBanner, AeField, AeResultPicker } from '@gadia/aether-ui';
import { Observable } from 'rxjs';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { listedName } from '@shared/person-name';

const TYPING_MS = 250;
const SHORTEST_SEARCH = 2;

export interface FoundName {
  id: string;
  firstName: string;
  lastName: string;
}

/**
 * Finds one person by name, among those that the page knows how to ask for.
 */
@Component({
  selector: 'gadia-name-search',
  imports: [AeBanner, AeField, AeResultPicker],
  template: `
    @if (problem()) {
      <ae-banner tone="danger">{{ problem() }}</ae-banner>
    }
    <ae-field [label]="label()">
      <ae-result-picker
        [label]="label()"
        [(text)]="text"
        [results]="results()"
        (picked)="picked.emit($event.person)"
      />
    </ae-field>
  `,
  host: { class: 'flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NameSearch<Found extends FoundName = FoundName> {
  readonly label = input.required<string>();
  readonly ask = input.required<(search: string) => Observable<Found[]>>();

  /** Tells two people of the same name apart */
  readonly describe = input<(person: Found) => string>();
  readonly picked = output<Found>();

  protected readonly text = signal('');
  protected readonly problem = signal('');

  /** The last answer, with the question it belongs to */
  private readonly answer = signal<{
    search: string;
    people: Found[];
  } | null>(null);
  protected readonly results = computed(() => {
    const answer = this.answer();
    if (answer?.search !== this.text().trim()) return null;
    return answer.people.map((person) => ({
      id: person.id,
      label: listedName(person),
      detail: this.describe()?.(person),
      person,
    }));
  });

  constructor() {
    effect((onCleanup) => {
      const search = this.text().trim();
      if (search.length < SHORTEST_SEARCH) return;
      const waiting = setTimeout(() => {
        const asked = this.read(search);
        onCleanup(() => asked.unsubscribe());
      }, TYPING_MS);
      onCleanup(() => clearTimeout(waiting));
    });
  }

  private read(search: string) {
    return this.ask()(search).subscribe({
      next: (people) => {
        this.problem.set('');
        this.answer.set({ search, people });
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
