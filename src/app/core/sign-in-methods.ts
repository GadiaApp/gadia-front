import { inject, Injectable, signal } from '@angular/core';

import { ApiClient, Response } from './api-client';

export type Methods = Response<'sign_in_settings.methods'>;

const USUAL: Methods = { isGadiaOpen: true, providers: [] };

/**
 * How the school lets people come in. Without an answer, the pages only offer the Gadia account:
 * nobody is stopped by a list that is missing.
 */
@Injectable({ providedIn: 'root' })
export class SignInMethods {
  private readonly api = inject(ApiClient);
  private readonly known = signal<Methods | null>(null);

  /** Null until the API has answered or failed */
  readonly current = this.known.asReadonly();

  load() {
    this.api.call('sign_in_settings.methods').subscribe({
      next: (methods) => this.known.set(methods),
      error: () => this.known.update((methods) => methods ?? USUAL),
    });
  }
}
