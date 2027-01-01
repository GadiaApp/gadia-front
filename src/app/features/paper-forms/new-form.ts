import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeEmptyState,
  AeField,
  AeInput,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { SchoolYears } from '@core/school-years';
import { UnsavedWork } from '@core/unsaved-work';
import { findNext } from '@features/next-year/years';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { YearStrip } from '@shared/year-strip';

import { FormFields } from './form-fields';
import {
  describeFormFailure,
  FormDraft,
  Level,
  sentDraft,
  suggestDraft,
} from './form-texts';

/**
 * A new form, with texts that are ready to print. It asks the pupils of a level which subjects they
 * want for the year to come.
 */
@Component({
  selector: 'gadia-new-form',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeEmptyState,
    AeField,
    AeInput,
    AeSkeletonRows,
    FormFields,
    PageLayout,
    RouterLink,
    YearStrip,
  ],
  template: `
    <gadia-page-layout compact [preparing]="!!year()">
      @if (year(); as shown) {
        <gadia-year-strip gadiaStrip home="/annee" [year]="shown" />
      }
      <div class="flex flex-col gap-0.5">
        <ae-breadcrumbs [items]="path" />
        <h1 class="ae-pagehead__title">Nouveau questionnaire</h1>
        <p class="ae-ui ae-muted">
          Une feuille par élève, à son nom. Ses réponses deviennent ses vœux.
        </p>
      </div>
      @if (problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="load()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (hasNoYear()) {
        <ae-empty-state icon="calendar-dots" heading="Aucune année à préparer">
          Les vœux se demandent pour l’année suivante. Elle n’existe pas encore.
        </ae-empty-state>
      } @else if (year(); as shown) {
        @if (level(); as chosen) {
          @if (draft(); as written) {
            <gadia-form-fields
              #fields
              [yearId]="shown.id"
              [levelId]="chosen.id"
              [draft]="written"
              (draftChange)="write($event)"
            >
              <ae-field label="Niveau de la rentrée" class="max-w-[280px]">
                <select #one aeInput (change)="levelId.set(one.value)">
                  @for (level of levels(); track level.id) {
                    <option
                      [value]="level.id"
                      [selected]="level.id === chosen.id"
                    >
                      {{ level.name }}
                    </option>
                  }
                </select>
              </ae-field>
              <div gadiaEnd class="flex flex-col gap-3">
                @if (change.problem(); as text) {
                  <ae-banner tone="danger">{{ text }}</ae-banner>
                }
                <div class="flex flex-wrap gap-2">
                  <button
                    aeButton
                    variant="primary"
                    [disabled]="!fields.isComplete()"
                    [loading]="change.sending()"
                    (click)="save()"
                  >
                    Enregistrer et continuer
                  </button>
                  <a aeButton variant="quiet" routerLink="/questionnaires"
                    >Annuler</a
                  >
                </div>
              </div>
            </gadia-form-fields>
          }
        } @else if (!problem()) {
          <ae-skeleton-rows [rows]="8" />
        }
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewForm {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly years = inject(SchoolYears);
  private readonly work = inject(UnsavedWork);
  private readonly destroyed = inject(DestroyRef);
  protected readonly change = injectChange();

  readonly annee = input<string>();
  readonly niveau = input<string>();

  protected readonly path = [
    { label: 'Questionnaires papier', link: '/questionnaires' },
    { label: 'Nouveau' },
  ];
  protected readonly year = computed(() =>
    findNext(this.years.all() ?? [], this.annee()),
  );
  protected readonly hasNoYear = computed(
    () => !!this.years.all() && !this.year(),
  );

  protected readonly levels = signal<Level[]>([]);
  protected readonly levelId = linkedSignal(() => this.niveau());

  /** The first level receives its pupils from elsewhere: nobody can ask them on paper */
  protected readonly level = computed(
    () =>
      this.levels().find(({ id }) => id === this.levelId()) ??
      this.levels().at(1) ??
      this.levels().at(0),
  );

  /** Another level starts again with its own texts */
  protected readonly draft = linkedSignal<FormDraft | null>(() => {
    const [level, year] = [this.level(), this.year()];
    return level && year ? suggestDraft(level, year) : null;
  });

  private readonly refusal = signal<ApiFailure | null>(null);
  protected readonly problem = computed(() => {
    const failure = this.refusal() ?? this.years.failure();
    return failure ? describeFormFailure(failure) : '';
  });

  constructor() {
    this.load();
    effect(() => this.years.view(this.year()?.id ?? null));
    this.destroyed.onDestroy(() => this.years.view(null));
  }

  protected load() {
    this.refusal.set(null);
    if (this.years.failure()) this.years.load();
    this.api
      .call('levels.index')
      .pipe(takeUntilDestroyed(this.destroyed))
      .subscribe({
        next: (levels) => this.levels.set(levels),
        error: (failure: ApiFailure) => this.refusal.set(failure),
      });
  }

  protected write(draft: FormDraft) {
    this.draft.set(draft);
    this.work.exists.set(true);
  }

  protected save() {
    const [year, level, draft] = [this.year(), this.level(), this.draft()];
    if (!year || !level || !draft) return;
    const call = this.api.call('forms.create', {
      params: { id: year.id },
      body: { ...sentDraft(draft), levelId: level.id },
    });
    this.change.send(
      call,
      ({ id }) => {
        this.work.exists.set(false);
        this.router.navigateByUrl(`/questionnaires/${id}/impression`);
      },
      describeFormFailure,
    );
  }
}
