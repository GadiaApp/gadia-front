import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeSkeletonRows,
  AeTabPanel,
  AeTabs,
} from '@gadia/aether-ui';

import { describeFailure } from '@core/error-messages';
import { SchoolYears, yearName } from '@core/school-years';
import { UnsavedWork } from '@core/unsaved-work';
import { PageLayout } from '@shared/page-layout';
import { YearSelect } from '@shared/year-select';
import { YearStrip } from '@shared/year-strip';

import { SlotsForm } from './slots-form';
import { WeeksForm } from './weeks-form';

const TABS = [
  { value: 'horaires', label: 'Horaires' },
  { value: 'semaines', label: 'Semaines A et B' },
];

/**
 * When the lessons of the school start and end, and its weeks A and B. The two tabs stay on the
 * page, so that nothing typed is lost from one to the other.
 */
@Component({
  selector: 'gadia-hours',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeSkeletonRows,
    AeTabPanel,
    AeTabs,
    PageLayout,
    SlotsForm,
    WeeksForm,
    YearSelect,
    YearStrip,
  ],
  template: `
    <gadia-page-layout compact [preparing]="year()?.state === 'upcoming'">
      @if (year(); as shown) {
        <gadia-year-strip
          gadiaStrip
          home="/emploi-du-temps/horaires"
          [year]="shown"
        />
      }
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Horaires et semaines</h1>
          <p class="ae-ui ae-muted min-h-[1lh]">
            @if (year(); as shown) {
              Les heures de cours de l’école, pour {{ yearName(shown) }}.
            }
          </p>
        </div>
        @if (year(); as shown) {
          <gadia-year-select [year]="shown" />
        }
      </div>
      @if (years.failure(); as failure) {
        <ae-banner tone="danger">
          {{ describeFailure(failure) }}
          <button aeActions aeButton size="sm" (click)="years.load()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (year(); as shown) {
        <ae-tabs #parts label="Horaires" [tabs]="tabs" [(value)]="tab" />
        <div [aeTabPanel]="parts" value="horaires">
          <gadia-slots-form [year]="shown" (saved)="followHours()" />
        </div>
        <div [aeTabPanel]="parts" value="semaines">
          <gadia-weeks-form [year]="shown" />
        </div>
      } @else if (years.all()) {
        <div class="ae-card">
          <ae-empty-state icon="calendar-dots" heading="Aucune année">
            Créez d’abord l’année scolaire.
          </ae-empty-state>
        </div>
      } @else if (!years.failure()) {
        <ae-skeleton-rows />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Hours {
  protected readonly years = inject(SchoolYears);
  protected readonly describeFailure = describeFailure;
  protected readonly yearName = yearName;
  protected readonly tabs = TABS;

  readonly annee = input<string>();

  protected readonly tab = signal<string | undefined>(TABS[0].value);
  protected readonly year = computed(() => this.years.find(this.annee()));
  private readonly slots = viewChild(SlotsForm);
  private readonly weeks = viewChild(WeeksForm);

  constructor() {
    const work = inject(UnsavedWork);
    effect(() => {
      const forms = [this.slots(), this.weeks()];
      work.exists.set(forms.some((form) => form?.isChanged()));
    });
    effect((onCleanup) => {
      this.years.view(this.year()?.id ?? null);
      onCleanup(() => this.years.view(null));
    });
  }

  /** The days of lessons decide which weeks are holidays */
  protected followHours() {
    const weeks = this.weeks();
    if (!weeks?.isChanged()) weeks?.load();
  }
}
