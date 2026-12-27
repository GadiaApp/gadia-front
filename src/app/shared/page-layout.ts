import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeMenuColumn,
  AeMenuDrawer,
  AeSkipLink,
  AeStickyBar,
  AeThemeButton,
  isWideScreen,
} from '@gadia/aether-ui';

import { Session } from '@core/session';

import { MainMenu } from './main-menu';
import { PersonMenu } from './person-menu';
import { SchoolBrand } from './school-brand';

/**
 * Page of somebody who is signed in: the menu on the left, a bar above the content. The whole
 * page scrolls while both stay in place, so that it can still be printed. The menu and the bar
 * have the same size on every page: only the content changes.
 */
@Component({
  selector: 'gadia-page-layout',
  imports: [
    AeBanner,
    AeMenuColumn,
    AeMenuDrawer,
    AeSkipLink,
    AeStickyBar,
    AeThemeButton,
    MainMenu,
    PersonMenu,
    RouterLink,
    SchoolBrand,
  ],
  template: `
    <a [aeSkipLink]="content">Aller au contenu</a>
    <div class="flex min-h-dvh">
      <div aeMenuColumn data-controls="full" [attr.data-density]="barDensity()">
        <gadia-main-menu />
      </div>
      <div
        class="flex min-w-0 flex-1 flex-col"
        [class.gadia-preparing]="preparing()"
      >
        <header
          aeStickyBar
          data-controls="full"
          [attr.data-density]="barDensity()"
        >
          <ae-menu-drawer class="lg:hidden"><gadia-main-menu /></ae-menu-drawer>
          <a
            routerLink="/"
            class="flex min-w-0 text-content no-underline lg:hidden"
            ><gadia-school-brand
          /></a>
          <div class="ml-auto flex flex-none items-center gap-2">
            <ae-theme-button />
            <gadia-person-menu />
          </div>
        </header>
        <ng-content select="[gadiaStrip]" />
        <main
          #content
          id="content"
          tabindex="-1"
          data-controls="full"
          [attr.data-density]="isCompact() ? barDensity() : null"
          [class.max-w-[86rem]]="wide()"
          [class.max-w-[72rem]]="!wide()"
          class="mx-auto flex w-full flex-col gap-5 px-4 pt-6 pb-8 outline-none md:px-6 md:pt-7"
        >
          @if (isOffline()) {
            <ae-banner tone="info" heading="Le serveur ne répond pas">
              En attendant, seuls vos appels du jour sont disponibles.
            </ae-banner>
          }
          <ng-content />
        </main>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageLayout {
  /** For the lists of the staff */
  readonly compact = input(false, { transform: booleanAttribute });

  /** A page with a panel next to a whole week */
  readonly wide = input(false, { transform: booleanAttribute });

  /** The page is about a year to come: its background says so */
  readonly preparing = input(false);

  private readonly session = inject(Session);
  protected readonly isOffline = this.session.isOffline;

  /** Who works all day with lists has smaller texts on every page, so that nothing moves */
  protected readonly isCompact = computed(
    () =>
      this.compact() ||
      this.session
        .account()
        ?.roles.some((role) =>
          ['admin', 'school_life', 'supervisor'].includes(role),
        ),
  );

  private readonly isWide = isWideScreen();

  /** A phone keeps the usual sizes, made for a finger */
  protected readonly barDensity = computed(() =>
    this.isWide() ? 'compact' : null,
  );
}
