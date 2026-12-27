import {
  computed,
  effect,
  inject,
  Injectable,
  Signal,
  signal,
  untracked,
} from '@angular/core';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { SchoolYears } from '@core/school-years';

export type Version = Response<'timetables.index'>[number];

/**
 * The versions of a year, and the draft that the address of the page asks for, or else the first.
 */
@Injectable()
export class DraftList {
  private readonly api = inject(ApiClient);
  private readonly years = inject(SchoolYears);
  private readonly askedYear = signal<Signal<string | undefined> | null>(null);
  private readonly askedDraft = signal<Signal<string | undefined> | null>(null);

  readonly year = computed(() => this.years.find(this.askedYear()?.()));

  /** Null until the first answer */
  readonly versions = signal<Version[] | null>(null);
  readonly problem = signal('');
  readonly draft = computed(() => {
    const drafts = (this.versions() ?? []).filter(
      ({ state }) => state === 'draft',
    );
    return (
      drafts.find(({ id }) => id === this.askedDraft()?.()) ?? drafts.at(0)
    );
  });
  readonly draftId = computed(() => this.draft()?.id);

  constructor() {
    effect(() => {
      const id = this.year()?.id ?? null;
      untracked(() => {
        this.years.view(id);
        this.versions.set(null);
        this.load();
      });
    });
  }

  /** The year and the version written in the address */
  follow(year: Signal<string | undefined>, draft: Signal<string | undefined>) {
    this.askedYear.set(year);
    this.askedDraft.set(draft);
  }

  load() {
    const id = this.year()?.id;
    if (!id) return;
    this.problem.set('');
    this.api.call('timetables.index', { params: { id } }).subscribe({
      next: (versions) => {
        if (id === this.year()?.id) this.versions.set(versions);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
