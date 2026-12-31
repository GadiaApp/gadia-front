import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AeBanner, AeButton, AeLink } from '@gadia/aether-ui';

import { BrowserPage } from '@core/browser-page';
import { ProviderExit } from '@core/providers';
import { AuthLayout } from '@shared/auth-layout';

/**
 * Gadia has let the person go, but their provider has not: the next one on this computer would come
 * back in with one click.
 */
@Component({
  selector: 'gadia-signed-out',
  imports: [AeBanner, AeButton, AeLink, AuthLayout, RouterLink],
  template: `
    <gadia-auth-layout heading="Vous êtes déconnecté de Gadia">
      @if (exit; as one) {
        @if (one.signOutUrl; as address) {
          <p>
            <strong>Vous êtes encore connecté à {{ one.name }}.</strong> Sur un
            ordinateur partagé, la personne suivante pourrait ouvrir votre
            compte.
          </p>
          <button
            aeButton
            variant="primary"
            size="lg"
            block
            (click)="leave(one.name, address)"
          >
            Se déconnecter aussi de {{ one.name }}
          </button>
        } @else {
          <ae-banner tone="warning" [heading]="one.name + ' ne répond pas'">
            Vous y êtes peut-être encore connecté. Sur un ordinateur partagé,
            fermez toutes les fenêtres du navigateur.
          </ae-banner>
        }
      }
      <p class="text-center">
        <a aeLink class="py-2" routerLink="/connexion"
          >Revenir à la connexion</a
        >
      </p>
    </gadia-auth-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignedOut {
  private readonly provider = inject(ProviderExit);
  private readonly page = inject(BrowserPage);
  protected readonly exit = this.provider.read();

  protected leave(name: string, address: string) {
    this.provider.leave(name);
    this.page.open(address);
  }
}
