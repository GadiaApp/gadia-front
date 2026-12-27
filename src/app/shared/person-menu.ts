import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeMenu,
  AeMenuItem,
  AeMenuLabel,
  AePanelTrigger,
  AePersonButton,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { BrowserPage } from '@core/browser-page';
import { RollCallSync } from '@core/roll-call-sync';
import { Session } from '@core/session';

const NOT_SENT =
  'Un appel n’est pas encore parti. Si vous vous déconnectez, il partira seulement quand vous vous reconnecterez sur cet appareil. Se déconnecter ?';

/**
 * What the person can do for themselves, behind their initials.
 */
@Component({
  selector: 'gadia-person-menu',
  imports: [
    AeMenu,
    AeMenuItem,
    AeMenuLabel,
    AePanelTrigger,
    AePersonButton,
    RouterLink,
  ],
  template: `
    <button aePersonButton [name]="name()" [aePanelTrigger]="menu"></button>
    <ae-menu #menu label="Mon menu">
      <div aeMenuLabel>{{ name() }}</div>
      <a aeMenuItem icon="gear" routerLink="/compte">Mon compte</a>
      <button aeMenuItem icon="sign-out" type="button" (click)="signOut()">
        Se déconnecter
      </button>
    </ae-menu>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonMenu {
  private readonly session = inject(Session);
  private readonly toaster = inject(AeToaster);
  private readonly sync = inject(RollCallSync);
  private readonly page = inject(BrowserPage);
  private isLeaving = false;

  protected readonly name = computed(() => {
    const account = this.session.account();
    return account ? `${account.firstName} ${account.lastName}` : '';
  });

  protected signOut() {
    if (this.isLeaving) return;
    this.isLeaving = true;
    void this.leave();
  }

  /** A roll call that has not left yet stays on the device, for this person only */
  private async leave() {
    if (this.sync.waiting() > 0) await this.sync.flush().catch(() => undefined);
    if (this.sync.waiting() > 0 && !this.page.ask(NOT_SENT)) {
      this.isLeaving = false;
      return;
    }
    this.session.signOut().subscribe({
      error: (failure: ApiFailure) => {
        this.isLeaving = false;
        this.toaster.show(
          `Vous êtes toujours connecté. ${describeFailure(failure)}`,
          { tone: 'danger' },
        );
      },
    });
  }
}
