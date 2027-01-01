import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { forkJoin, of, Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { SchoolYears } from '@core/school-years';
import { findFormer, findNext } from '@features/next-year/years';
import { Training, trainingsOf } from '@features/trainings/training-texts';
import { canHaveSpecialities } from '@shared/level-grades';

import {
  byText,
  Electives,
  firstLevel,
  Level,
  PupilChoice,
  pupilsOf,
  Subject,
} from './group-texts';

/**
 * A level of the year to come, with what its pupils chose and the groups made for them. Each page
 * has its own, and reads everything again after a change.
 */
@Injectable()
export class GroupsStore {
  private readonly api = inject(ApiClient);
  private readonly years = inject(SchoolYears);
  private readonly abilities = inject(Abilities);

  readonly askedYear = signal<string | undefined>(undefined);
  readonly askedLevel = signal<string | undefined>(undefined);

  readonly year = computed(() =>
    findNext(this.years.all() ?? [], this.askedYear()),
  );
  readonly former = computed(() => {
    const year = this.year();
    return year ? findFormer(this.years.all() ?? [], year) : null;
  });
  readonly hasNoYear = computed(() => !!this.years.all() && !this.year());
  readonly canMakeGroups = computed(() => this.abilities.can('class.manage'));

  private readonly loaded = signal<{
    levels: Level[];
    subjects: Subject[];
    trainings: Training[];
    pupils: PupilChoice[];
  } | null>(null);
  readonly levels = computed(() => this.loaded()?.levels ?? []);
  readonly subjects = computed(() => this.loaded()?.subjects ?? []);
  readonly level = computed(() => {
    const loaded = this.loaded();
    if (!loaded) return null;
    const { levels, pupils } = loaded;
    return (
      levels.find(({ id }) => id === this.askedLevel()) ??
      firstLevel(pupils, levels) ??
      null
    );
  });
  readonly trainings = computed(() => {
    const level = this.level();
    return level ? trainingsOf(this.loaded()?.trainings ?? [], level.id) : [];
  });
  readonly trainingName = (id: string | undefined) =>
    this.trainings().find((one) => one.id === id)?.name ?? '';

  /**
   * The trainings of the level say it, or else its name: in a collège and for the Seconde, only
   * the options and the languages are asked.
   */
  readonly hasSpecialities = computed(() => {
    const [level, trainings] = [this.level(), this.trainings()];
    if (trainings.length)
      return trainings.some(({ hasElectives }) => hasElectives);
    return !!level && canHaveSpecialities(level);
  });
  readonly pupils = computed(() => {
    const [loaded, level] = [this.loaded(), this.level()];
    return loaded && level ? pupilsOf(loaded.pupils, level.id) : [];
  });

  /** Null until the answer comes, and for somebody who only writes the choices */
  readonly electives = signal<Electives | null>(null);
  readonly isReady = computed(
    () => !!this.loaded() && (!this.canMakeGroups() || !!this.electives()),
  );

  private readonly refusal = signal<ApiFailure | null>(null);
  readonly problem = computed(() => {
    const failure = this.refusal() ?? this.years.failure();
    return failure ? describeFailure(failure) : '';
  });

  private readonly known = computed(
    () => new Map(this.subjects().map((subject) => [subject.id, subject])),
  );
  readonly subjectName = (id: string) =>
    this.known().get(id)?.shortName ?? 'une matière retirée';
  readonly subjectColor = (id: string) => this.known().get(id)?.colour ?? 1;
  readonly nameAll = (ids: string[]) =>
    ids.map(this.subjectName).sort(byText).join(', ');

  private reading = Subscription.EMPTY;
  private readingGroups = Subscription.EMPTY;

  constructor() {
    effect(() => {
      const id = this.year()?.id ?? null;
      untracked(() => {
        this.years.view(id);
        this.loaded.set(null);
        this.load();
      });
    });
    effect(() => {
      const isKnown = !!this.level()?.id;
      untracked(() => {
        this.electives.set(null);
        if (isKnown) this.loadGroups();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.reading.unsubscribe();
      this.readingGroups.unsubscribe();
      this.years.view(null);
    });
  }

  reload() {
    if (!this.years.all()) return this.years.load();
    this.load();
    this.loadGroups();
  }

  private load() {
    this.reading.unsubscribe();
    this.refusal.set(null);
    const year = this.year();
    if (!year) return;
    this.reading = forkJoin({
      levels: this.api.call('levels.index'),
      subjects: this.api.call('subjects.index'),
      trainings: this.api.call('trainings.index'),
      pupils: this.abilities.can('pupil.enrol')
        ? this.api.call('choices.index', { params: { id: year.id } })
        : of([]),
    }).subscribe({
      next: (loaded) => this.loaded.set(loaded),
      error: (failure: ApiFailure) => this.refusal.set(failure),
    });
  }

  private loadGroups() {
    this.readingGroups.unsubscribe();
    const [year, level] = [this.year(), this.level()];
    if (!year || !level || !this.canMakeGroups()) return;
    const params = { id: year.id, levelId: level.id };
    this.readingGroups = this.api.call('electives.show', { params }).subscribe({
      next: (electives) => this.electives.set(electives),
      error: (failure: ApiFailure) => this.refusal.set(failure),
    });
  }
}
