import { ErrorHandler, inject, Injectable } from '@angular/core';

import { BrowserPage } from '@core/browser-page';

const WAIT_MS = 60_000;

/**
 * Nobody is in front of a display to load it again: after an error, it does it by itself. The
 * screen never shows what happened.
 */
@Injectable({ providedIn: 'root' })
export class DisplayErrors implements ErrorHandler {
  private readonly page = inject(BrowserPage);
  private isPlanned = false;

  handleError(error: unknown) {
    console.error(error);
    if (this.isPlanned) return;
    this.isPlanned = true;
    setTimeout(() => this.page.reload(), WAIT_MS);
  }
}
