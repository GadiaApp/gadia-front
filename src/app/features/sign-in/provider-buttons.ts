import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { AeButton } from '@gadia/aether-ui';

import { BrowserPage } from '@core/browser-page';
import { providerStart } from '@core/providers';

/**
 * Ways in from the providers of the school. Their logo is never shown: the name is enough.
 */
@Component({
  selector: 'gadia-provider-buttons',
  imports: [AeButton],
  template: `
    @for (provider of providers(); track provider.id) {
      <button
        aeButton
        size="lg"
        block
        icon="sign-in"
        [variant]="again() ? 'secondary' : 'primary'"
        (click)="open(provider.id)"
      >
        {{ again() ? 'Réessayer' : 'Se connecter' }} avec {{ provider.name }}
      </button>
    }
    @if (providers().length > 1) {
      <p class="ae-small ae-muted text-center">
        Choisissez celui que vous utilisez déjà.
      </p>
    }
  `,
  host: { class: 'flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderButtons {
  private readonly page = inject(BrowserPage);
  readonly providers = input.required<{ id: string; name: string }[]>();
  readonly returnTo = input('/');

  /** After a failure, the Gadia account comes first */
  readonly again = input(false);

  protected open(id: string) {
    this.page.open(providerStart(id, this.returnTo()));
  }
}
