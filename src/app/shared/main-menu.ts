import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import {
  IsActiveMatchOptions,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { AeNavGroup, AeNavItem } from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';

import { PAGE_GROUPS, SCHOOL_PAGES } from './pages';
import { SchoolBrand } from './school-brand';

/** A page keeps its entry whatever the day or the filters in its address */
const THIS_PART: IsActiveMatchOptions = {
  paths: 'subset',
  queryParams: 'ignored',
  matrixParams: 'ignored',
  fragment: 'ignored',
};
const THIS_PAGE: IsActiveMatchOptions = { ...THIS_PART, paths: 'exact' };

const HOME = { address: '/', icon: 'house', label: 'Accueil' } as const;

/**
 * The school, then the pages of the application. Shown in the column of a computer and in the
 * drawer of a phone.
 */
@Component({
  selector: 'gadia-main-menu',
  imports: [AeNavGroup, AeNavItem, RouterLink, RouterLinkActive, SchoolBrand],
  template: `
    <gadia-school-brand withYear class="px-2 pt-2" />
    <nav
      class="flex flex-col gap-(--gap-md)"
      aria-label="Navigation principale"
    >
      @for (group of groups(); track group.label) {
        <ae-nav-group [label]="group.label">
          @for (entry of group.entries; track entry.address) {
            <a
              #here="routerLinkActive"
              aeNavItem
              routerLinkActive
              [routerLink]="entry.address"
              [routerLinkActiveOptions]="matchOf(entry.address)"
              [icon]="entry.icon"
              [label]="entry.label"
              [active]="here.isActive"
            ></a>
          }
        </ae-nav-group>
      }
    </nav>
  `,
  host: { class: 'flex flex-col gap-(--gap-md)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainMenu {
  private readonly abilities = inject(Abilities);

  /** The address of another page starts with the one of these */
  protected readonly matchOf = (address: string) =>
    ['/', '/emploi-du-temps'].includes(address) ? THIS_PAGE : THIS_PART;

  /** Without the groups that the person cannot open at all */
  protected readonly groups = computed(() => {
    const open = SCHOOL_PAGES.filter(({ isOpen }) => isOpen(this.abilities));
    return [
      { label: undefined, entries: [HOME] },
      ...PAGE_GROUPS.map((label) => ({
        label,
        entries: open.filter(({ group }) => group === label),
      })),
    ].filter(({ entries }) => entries.length > 0);
  });
}
