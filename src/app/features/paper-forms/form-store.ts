import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { forkJoin, Subscription, switchMap, takeWhile, timer } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { SchoolYears } from '@core/school-years';

import {
  describeFormFailure,
  expectedPupils,
  isServed,
  Level,
  PaperForm,
  Scan,
} from './form-texts';

const POLL_MS = 3000;

const isReading = (scans: Scan[]) =>
  scans.some(({ state }) => state === 'reading');

/**
 * A form on paper, its pupils and its scans. Each page has its own, and reads everything again after
 * a change. While a scan is being read, its progress comes by itself.
 */
@Injectable()
export class FormStore {
  private readonly api = inject(ApiClient);
  private readonly years = inject(SchoolYears);

  readonly id = signal<string | null>(null);

  private readonly loaded = signal<{
    form: PaperForm;
    levels: Level[];
    scans: Scan[];
  } | null>(null);
  readonly form = computed(() => this.loaded()?.form ?? null);
  readonly levels = computed(() => this.loaded()?.levels ?? []);
  readonly scans = computed(() => this.loaded()?.scans ?? []);
  readonly level = computed(() =>
    this.levels().find(({ id }) => id === this.form()?.levelId),
  );

  readonly expected = computed(() => {
    const loaded = this.loaded();
    return loaded ? expectedPupils(loaded.form, loaded.levels) : [];
  });
  readonly served = computed(() => this.form()?.pupils.filter(isServed) ?? []);
  readonly waiting = computed(() =>
    this.served().filter(({ sheet }) => sheet.state === 'review'),
  );

  /** Nobody reads the sheet of their own family */
  readonly toReview = computed(() =>
    this.waiting().filter(({ sheet }) => !sheet.isOwnFamily),
  );
  readonly missing = computed(() =>
    this.served().filter(({ sheet }) => sheet.state === 'missing'),
  );
  readonly answered = computed(() =>
    this.served().filter(({ sheet }) => sheet.state === 'answered'),
  );
  readonly pages = computed(() =>
    this.scans().flatMap((scan) => scan.pages.map((page) => ({ scan, page }))),
  );
  readonly unreadable = computed(() =>
    this.pages().filter(({ page }) => page.role === 'unreadable'),
  );
  readonly isReading = computed(() => isReading(this.scans()));

  private readonly refusal = signal<ApiFailure | null>(null);
  readonly problem = computed(() => {
    const failure = this.refusal();
    return failure ? describeFormFailure(failure) : '';
  });

  private reading = Subscription.EMPTY;
  private following = Subscription.EMPTY;

  constructor() {
    effect(() => {
      this.id();
      untracked(() => {
        this.loaded.set(null);
        this.reload();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      this.years.view(null);
    });
  }

  reload() {
    this.stop();
    this.refusal.set(null);
    const id = this.id();
    if (!id) return;
    const params = { id };
    this.reading = forkJoin({
      form: this.api.call('forms.show', { params }),
      levels: this.api.call('levels.index'),
      scans: this.api.call('form_scans.index', { params }),
    }).subscribe({
      next: (loaded) => {
        this.loaded.set(loaded);
        if (isReading(loaded.scans)) this.follow(id);
      },
      error: (failure: ApiFailure) => this.refusal.set(failure),
    });
  }

  private stop() {
    this.reading.unsubscribe();
    this.following.unsubscribe();
  }

  /** Once every scan is read, the sheets have changed too */
  private follow(id: string) {
    this.following = timer(POLL_MS, POLL_MS)
      .pipe(
        switchMap(() =>
          this.api.callQuietly('form_scans.index', { params: { id } }),
        ),
        takeWhile(isReading, true),
      )
      .subscribe({
        next: (scans) =>
          this.loaded.update((loaded) => loaded && { ...loaded, scans }),
        error: (failure: ApiFailure) => this.refusal.set(failure),
        complete: () => this.reload(),
      });
  }
}
