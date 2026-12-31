import { inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { ApiClient } from '@core/api-client';

import { Settings } from './spaces';

/**
 * What the server knows of the sign-in, for one page. It is read again before each change: another
 * administrator may have changed something since, and must not lose it.
 */
@Injectable()
export class SettingsStore {
  private readonly api = inject(ApiClient);
  private readonly known = signal<Settings | null>(null);

  /** Null until the first answer */
  readonly settings = this.known.asReadonly();

  read(): Observable<Settings> {
    return this.api
      .call('sign_in_settings.show')
      .pipe(tap((settings) => this.known.set(settings)));
  }
}
