import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCell,
  AeDataTable,
  AeEmptyState,
  AeIcon,
  AeLine,
  AeLines,
  AeLineText,
  AeSegmentedControl,
  AeSkeletonRows,
  isWideScreen,
  TableColumn,
} from '@gadia/aether-ui';
import { forkJoin, Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { SchoolYears } from '@core/school-years';
import { findNext } from '@features/next-year/years';
import { PageLayout } from '@shared/page-layout';
import { YearStrip } from '@shared/year-strip';

import {
  describeFormFailure,
  describeReturn,
  firstPage,
  FormLine,
  Level,
  stateOf,
} from './form-texts';

/**
 * The forms on paper for the year to come, those that run first.
 */
@Component({
  selector: 'gadia-forms-list',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCell,
    AeDataTable,
    AeEmptyState,
    AeIcon,
    AeLine,
    AeLines,
    AeLineText,
    AeSegmentedControl,
    AeSkeletonRows,
    PageLayout,
    RouterLink,
    YearStrip,
  ],
  templateUrl: './forms-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormsList {
  private readonly api = inject(ApiClient);
  private readonly years = inject(SchoolYears);
  private readonly abilities = inject(Abilities);

  readonly annee = input<string>();

  protected readonly isWide = isWideScreen();
  protected readonly stateOf = stateOf;
  protected readonly describeReturn = describeReturn;
  protected readonly columns: TableColumn[] = [
    { key: 'name', label: 'Questionnaire', width: '38%' },
    { key: 'state', label: 'État', width: '14%' },
    { key: 'sheets', label: 'Feuilles' },
    { key: 'todo', label: 'À faire', width: '16%' },
  ];

  protected readonly year = computed(() =>
    findNext(this.years.all() ?? [], this.annee()),
  );
  protected readonly hasNoYear = computed(
    () => !!this.years.all() && !this.year(),
  );
  protected readonly canPrepare = this.abilities.can('class.manage');

  private readonly loaded = signal<{
    forms: FormLine[];
    levels: Level[];
  } | null>(null);
  protected readonly forms = computed(() => this.loaded()?.forms ?? null);
  protected readonly view = signal<'running' | 'closed' | null>('running');
  private readonly running = computed(
    () => this.forms()?.filter(({ closedAt }) => !closedAt) ?? [],
  );
  private readonly closed = computed(
    () => this.forms()?.filter(({ closedAt }) => closedAt) ?? [],
  );
  protected readonly views = computed(() => [
    { value: 'running' as const, label: `En cours, ${this.running().length}` },
    { value: 'closed' as const, label: `Clos, ${this.closed().length}` },
  ]);
  protected readonly rows = computed(() =>
    this.view() === 'closed' ? this.closed() : this.running(),
  );

  private readonly refusal = signal<ApiFailure | null>(null);
  protected readonly problem = computed(() => {
    const failure = this.refusal() ?? this.years.failure();
    return failure ? describeFormFailure(failure) : '';
  });

  private reading = Subscription.EMPTY;

  constructor() {
    effect(() => {
      const id = this.year()?.id ?? null;
      untracked(() => {
        this.years.view(id);
        this.loaded.set(null);
        this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.reading.unsubscribe();
      this.years.view(null);
    });
  }

  protected levelName({ levelId }: FormLine) {
    return this.loaded()?.levels.find(({ id }) => id === levelId)?.name ?? '';
  }

  protected linkOf(form: FormLine) {
    return ['/questionnaires', form.id, firstPage(form)];
  }

  protected load() {
    this.reading.unsubscribe();
    this.refusal.set(null);
    if (!this.years.all() && this.years.failure()) return this.years.load();
    const year = this.year();
    if (!year) return;
    this.reading = forkJoin({
      forms: this.api.call('forms.index', { params: { id: year.id } }),
      levels: this.api.call('levels.index'),
    }).subscribe({
      next: (loaded) => this.loaded.set(loaded),
      error: (failure: ApiFailure) => this.refusal.set(failure),
    });
  }
}
