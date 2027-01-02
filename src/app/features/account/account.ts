import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  AeAppearance,
  AePageSection,
  AeSegmentedControl,
  ChoiceOption,
  Theme,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient } from '@core/api-client';
import { PageLayout } from '@shared/page-layout';

import { Activity } from './activity';
import { ChildPhotos } from './child-photos';
import { ChangePassword } from './change-password';
import { Devices } from './devices';
import { RecoveryEmailCard } from './recovery-email';
import { SecondStepCard } from './second-step-card';
import { SignInWays, Ways } from './sign-in-ways';

/** Without an answer, the page stays the usual one */
const USUAL: Ways = {
  links: [],
  providers: [],
  hasPassword: true,
  canHavePassword: true,
};

@Component({
  selector: 'gadia-account',
  imports: [
    Activity,
    AePageSection,
    AeSegmentedControl,
    ChangePassword,
    ChildPhotos,
    Devices,
    PageLayout,
    RecoveryEmailCard,
    SecondStepCard,
    SignInWays,
  ],
  template: `
    <gadia-page-layout>
      <h1 class="ae-pagehead__title">Mon compte</h1>
      @if (ways(); as known) {
        <gadia-sign-in-ways [ways]="known" (changed)="refresh()" />
        @if (known.hasPassword) {
          <gadia-change-password (changed)="refresh()" />
        }
      }
      <gadia-second-step-card [version]="version()" (changed)="refresh()" />
      @if (ways()?.hasPassword) {
        <gadia-recovery-email [version]="version()" (changed)="refresh()" />
      }
      <gadia-devices [version]="version()" (closed)="refresh()" />
      @if (hasChildren) {
        <gadia-child-photos />
      }
      <ae-page-section heading="Apparence" detail="Sur cet appareil seulement.">
        <div>
          <ae-segmented-control
            label="Apparence"
            [options]="themes"
            [(value)]="appearance.theme"
          />
        </div>
      </ae-page-section>
      <gadia-activity [version]="version()" />
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPage {
  protected readonly appearance = inject(AeAppearance);
  protected readonly themes: ChoiceOption<Theme>[] = [
    { value: 'system', label: 'Automatique' },
    { value: 'light', label: 'Clair' },
    { value: 'dark', label: 'Sombre' },
  ];

  protected readonly hasChildren = inject(Abilities).can('photo.allow');

  /** Goes up after each action, to read the lists again */
  protected readonly version = signal(0);

  /** Null until the first answer: the cards of a password that does not exist never show */
  protected readonly ways = signal<Ways | null>(null);

  constructor() {
    const api = inject(ApiClient);
    effect((onCleanup) => {
      this.version();
      const answer = api.call('account_links.index').subscribe({
        next: (ways) => this.ways.set(ways),
        error: () => this.ways.update((ways) => ways ?? USUAL),
      });
      onCleanup(() => answer.unsubscribe());
    });
  }

  protected refresh() {
    this.version.update((version) => version + 1);
  }
}
