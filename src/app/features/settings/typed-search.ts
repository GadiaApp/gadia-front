import { signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';

const WAIT = 300;
const SHORTEST = 2;

/**
 * A search that starts once the person stops typing. Only the last answer counts.
 */
export class TypedSearch<Found> {
  readonly text = signal('');

  /** Null while there is nothing to show */
  readonly found = signal<Found[] | null>(null);
  private timer?: ReturnType<typeof setTimeout>;
  private pending = Subscription.EMPTY;

  constructor(
    private readonly ask: (text: string) => Observable<Found[]>,
    private readonly fail: (problem: string) => void,
  ) {}

  type(text: string) {
    this.text.set(text);
    this.stop();
    const asked = text.trim();
    if (asked.length < SHORTEST) this.found.set(null);
    else this.timer = setTimeout(() => this.start(asked), WAIT);
  }

  clear() {
    this.stop();
    this.text.set('');
    this.found.set(null);
  }

  stop() {
    clearTimeout(this.timer);
    this.pending.unsubscribe();
  }

  private start(text: string) {
    this.fail('');
    this.pending = this.ask(text).subscribe({
      next: (found) => this.found.set(found),
      error: (failure: ApiFailure) => this.fail(describeFailure(failure)),
    });
  }
}
