import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeEmptyState,
  AeField,
  AeInput,
  AePageLinks,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { yearName } from '@core/school-years';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';
import { YearStrip } from '@shared/year-strip';

import { GroupsStore } from './groups-store';

const PAGES = [
  { id: 'voeux', label: 'Vœux', action: 'pupil.enrol' },
  { id: 'reglages', label: 'Réglages des groupes', action: 'class.manage' },
  { id: 'proposes', label: 'Groupes proposés', action: 'class.manage' },
  { id: 'separer', label: 'Séparer et réunir', action: 'placement.prepare' },
  { id: 'classes', label: 'Classes', action: 'class.manage' },
] as const;

/** Pages with nothing to say about a level without specialities */
const OF_SPECIALITIES: string[] = ['reglages', 'proposes'];

/**
 * What the pages about the groups of a year share: the year, the level, and how to go from one to
 * another.
 */
@Component({
  selector: 'gadia-groups-frame',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeEmptyState,
    AeField,
    AeInput,
    AePageLinks,
    AeSkeletonRows,
    PageLayout,
    RouterLink,
    YearStrip,
  ],
  template: `
    <gadia-page-layout compact [preparing]="!!store.year()">
      @if (store.year(); as year) {
        <gadia-year-strip gadiaStrip home="/annee" [year]="year" />
      }
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex flex-col gap-0.5">
          <ae-breadcrumbs [items]="path()" />
          <h1 class="ae-pagehead__title">Groupes et classes</h1>
          <p class="ae-ui ae-muted min-h-[1lh]">{{ summary() }}</p>
        </div>
        @if (store.level(); as level) {
          <ae-field label="Niveau de la rentrée" class="w-full md:w-[220px]">
            <select #chosen aeInput (change)="open(chosen.value)">
              @for (one of store.levels(); track one.id) {
                <option [value]="one.id" [selected]="one.id === level.id">
                  {{ one.name }}
                </option>
              }
            </select>
          </ae-field>
        }
      </div>
      @if (links().length > 1) {
        <ae-page-links
          label="Préparer les groupes et les classes"
          [links]="links()"
        />
      }
      @if (store.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="store.reload()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (store.hasNoYear()) {
        <ae-empty-state icon="calendar-dots" heading="Aucune année à préparer">
          Créez d’abord l’année suivante.
          <a aeActions aeButton variant="primary" routerLink="/annee/preparer"
            >Préparer l’année suivante</a
          >
        </ae-empty-state>
      } @else if (store.isReady()) {
        <ng-content />
      } @else if (!store.problem()) {
        <ae-skeleton-rows [rows]="8" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupsFrame {
  protected readonly store = inject(GroupsStore);
  private readonly router = inject(Router);
  private readonly abilities = inject(Abilities);

  readonly page = input.required<(typeof PAGES)[number]['id']>();

  protected readonly path = computed(() => {
    const year = this.store.year();
    return [
      { label: 'Année scolaire', link: '/annee' },
      {
        label: year ? `Préparer ${yearName(year)}` : 'Préparer',
        link: '/annee/preparer',
      },
      { label: 'Groupes et classes' },
    ];
  });
  protected readonly summary = computed(() => {
    const level = this.store.level();
    return level
      ? `${level.name}, ${counted(this.store.pupils().length, 'élève')}`
      : '';
  });
  protected readonly links = computed(() => {
    const query = {
      annee: this.store.year()?.id,
      niveau: this.store.level()?.id,
    };
    const hasSpecialities = this.store.hasSpecialities();
    const opened = PAGES.filter(
      ({ id, action }) =>
        this.abilities.can(action) &&
        (hasSpecialities ||
          !OF_SPECIALITIES.includes(id) ||
          id === this.page()),
    );
    return opened.map(({ id, label }) => ({
      label: id === 'voeux' && !hasSpecialities ? 'Options et langues' : label,
      query,
      current: id === this.page(),
      link: `/annee/preparer/groupes/${id}`,
    }));
  });

  protected open(niveau: string) {
    this.router.navigate([], {
      queryParams: { niveau },
      queryParamsHandling: 'merge',
    });
  }
}
