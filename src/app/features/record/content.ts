import { DestroyRef, inject, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';

/**
 * What a page shows, asked again after each change. The last answer stays while the next one comes,
 * and an answer to an older question is forgotten.
 */
export function injectContent<Content>(ask: () => Observable<Content>) {
  const content = signal<Content | null>(null);
  const problem = signal('');
  let pending = Subscription.EMPTY;
  inject(DestroyRef).onDestroy(() => pending.unsubscribe());

  function load() {
    pending.unsubscribe();
    pending = ask().subscribe({
      next: (answer) => {
        problem.set('');
        content.set(answer);
      },
      error: (failure: ApiFailure) => problem.set(describeFailure(failure)),
    });
  }

  /** Something else is asked: what was shown answers another question */
  function restart() {
    content.set(null);
    problem.set('');
    load();
  }

  return {
    load,
    restart,
    content: content.asReadonly(),
    problem: problem.asReadonly(),
  };
}
