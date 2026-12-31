import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { AeSearchField } from '@gadia/aether-ui';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';

export type Answer = Response<'study.gate'>;

const SHORTEST = 2;
const WAIT_MS = 250;

/** What was read about who can go out is soon wrong */
const REFRESH_MS = 30_000;

/**
 * Finds pupils of the whole school by their names. What was typed stays out of the address: it
 * is a name.
 */
@Component({
  selector: 'gadia-pupil-search',
  imports: [AeSearchField],
  template: `
    <ae-search-field
      [label]="label()"
      placeholder="Nom ou prénom"
      [value]="typed()"
      (valueChange)="typed.set($event ?? '')"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilSearch {
  private readonly api = inject(ApiClient);

  readonly label = input.required<string>();

  /** Null while there is nothing to show */
  readonly found = output<Answer | null>();
  readonly failed = output<string>();

  protected readonly typed = signal('');
  private pending = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      const name = this.typed().trim();
      untracked(() => this.found.emit(null));
      if (name.length < SHORTEST) return;
      const first = setTimeout(() => this.read(name), WAIT_MS);
      const timer = setInterval(() => this.read(name, true), REFRESH_MS);
      onCleanup(() => {
        clearTimeout(first);
        clearInterval(timer);
        this.pending.unsubscribe();
      });
    });
    inject(DestroyRef).onDestroy(() => this.pending.unsubscribe());
  }

  clear() {
    this.typed.set('');
  }

  private read(name: string, isQuiet = false) {
    const sent = { query: { name } };
    this.pending.unsubscribe();
    this.pending = (
      isQuiet
        ? this.api.callQuietly('study.gate', sent)
        : this.api.call('study.gate', sent)
    ).subscribe({
      next: (answer) => {
        this.failed.emit('');
        this.found.emit(answer);
      },
      error: (failure: ApiFailure) => {
        this.found.emit(null);
        this.failed.emit(describeFailure(failure));
      },
    });
  }
}
