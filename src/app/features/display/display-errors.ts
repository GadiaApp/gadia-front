import { ErrorHandler, Injectable } from '@angular/core';

const WAIT_MS = 60_000;

/**
 * Nobody is in front of a display to load it again: after an error, it does it by itself, a
 * minute later. It only asks for it here: the loop waits until the server answers and no alert
 * is shown. The screen never says what happened.
 */
@Injectable({ providedIn: 'root' })
export class DisplayErrors implements ErrorHandler {
  private since: number | null = null;

  handleError(error: unknown) {
    console.error(error);
    this.since ??= performance.now();
  }

  needsReload() {
    return this.since !== null && performance.now() - this.since >= WAIT_MS;
  }
}
