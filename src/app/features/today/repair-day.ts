import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeCheckbox,
  AeEmptyState,
  AeRadioGroup,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { AeNotifyBlock } from '@gadia/aether-ui/timetable';
import { forkJoin, Subscription } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';

import {
  fullDay,
  momentOf,
  readDay,
  writeMinute,
  writeMoment,
} from '../timetable/schedule';
import { Day, dayToSettle, titleOf, tooLate } from './day-texts';
import { DayRepair, describeRepairMove, titleRepair } from './repair-texts';

type Scope = 'displacedSessions' | 'sameStudents' | 'wholeSchool';

const SCOPES: { value: Scope; label: string; hint: string }[] = [
  {
    value: 'sameStudents',
    label: 'Les cours des mêmes élèves',
    hint: 'Conseillé. Les autres classes ne changent pas.',
  },
  {
    value: 'displacedSessions',
    label: 'Seulement ces cours',
    hint: 'Aucun autre cours ne bouge. Moins de solutions possibles.',
  },
  {
    value: 'wholeSchool',
    label: 'Toute l’école',
    hint: 'Plus de solutions, mais cela peut déranger beaucoup de monde.',
  },
];

/** Refusals that mean that the week is not what it was */
const STALE = [
  'E_CHANGED_MEANWHILE',
  'E_LESSON_CLASH',
  'E_LESSON_BEGUN',
  'E_LESSON_CANCELLED',
  'E_LESSON_NOT_FOUND',
];

/**
 * Looks for other hours, in the same week, for lessons that cannot take place. The solver looks, the
 * person chooses, and nothing moves before that.
 */
@Component({
  selector: 'gadia-repair-day',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeCheckbox,
    AeEmptyState,
    AeNotifyBlock,
    AeRadioGroup,
    AeSkeletonRows,
    PageLayout,
    RouterLink,
  ],
  templateUrl: './repair-day.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepairDayPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly scopes = SCOPES;
  protected readonly counted = counted;

  readonly jour = input<string>();

  protected readonly day = computed(
    () => readDay(this.jour()) ?? dayToSettle(momentOf(new Date())),
  );
  protected readonly dayText = computed(() => fullDay(this.day()));
  protected readonly path = computed(() => [
    { label: 'Aujourd’hui', link: '/emploi-du-temps/aujourd-hui' },
    { label: 'Proposer d’autres heures' },
  ]);

  private readonly shown = signal<Day | null>(null);
  private readonly rooms = signal(new Map<string, string>());
  protected readonly isReady = computed(() => this.shown() !== null);
  protected readonly canRepair = computed(
    () => this.shown()?.canRepair ?? false,
  );
  protected readonly problem = signal('');

  protected readonly lessons = computed(() =>
    (this.shown()?.pending ?? [])
      .filter(({ hasBegun }) => !hasBegun)
      .map((lesson) => ({
        id: lesson.id,
        text: `${titleOf(lesson)}, ${writeMinute(lesson.startMinute)}`,
      })),
  );
  private readonly leftOutIds = signal<string[]>([]);
  protected readonly askedIds = computed(() =>
    this.lessons()
      .map(({ id }) => id)
      .filter((id) => !this.leftOutIds().includes(id)),
  );
  protected readonly scope = signal<Scope>('sameStudents');

  /** Null until somebody looks for proposals with these choices */
  protected readonly found = linkedSignal<unknown, DayRepair[] | null>({
    source: () => [this.askedIds(), this.scope()],
    computation: () => null,
  });
  protected readonly isSearching = signal(false);
  protected readonly isStale = signal(false);
  protected readonly chosenIndex = linkedSignal<unknown, number>({
    source: this.found,
    computation: () => 0,
  });
  protected readonly options = computed(() =>
    (this.found() ?? []).map(({ moves, pupilCount }, index) => ({
      value: index,
      label: `Proposition ${index + 1}`,
      hint: `${titleRepair(moves, this.askedIds())}. ${counted(pupilCount, 'élève')} à prévenir.`,
    })),
  );
  protected readonly chosen = computed(
    () => this.found()?.at(this.chosenIndex()) ?? null,
  );
  protected readonly lines = computed(() =>
    (this.chosen()?.moves ?? []).map((move) =>
      describeRepairMove(move, this.rooms()),
    ),
  );

  protected readonly isUrgent = signal(false);
  protected readonly people = computed(
    () =>
      `${counted(this.chosen()?.pupilCount ?? 0, 'élève')}, leurs responsables et les professeurs`,
  );
  protected readonly seenAt = computed(() => {
    const shownAt = this.shown()?.shownAt;
    return shownAt ? writeMoment(shownAt, momentOf(new Date())) : undefined;
  });
  protected readonly isLate = computed(() => {
    const shownAt = this.shown()?.shownAt ?? null;
    const moments = (this.chosen()?.moves ?? []).flatMap((move) => [
      move.lesson,
      { date: move.day, startMinute: move.startMinute },
    ]);
    return !this.isUrgent() && moments.some((one) => tooLate(one, shownAt));
  });

  private searching = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.day();
      const pending = untracked(() => this.load());
      onCleanup(() => pending.unsubscribe());
    });
  }

  protected load() {
    this.searching.unsubscribe();
    this.problem.set('');
    this.shown.set(null);
    return forkJoin({
      day: this.api.call('days.show', { params: { day: this.day() } }),
      choices: this.api.call('schedules.choices'),
    }).subscribe({
      next: ({ day, choices }) => {
        this.rooms.set(
          new Map(choices.rooms.map(({ id, name }) => [id, name])),
        );
        this.shown.set(day);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected choose(scope: Scope | null) {
    this.searching.unsubscribe();
    this.scope.set(scope ?? 'sameStudents');
  }

  protected toggle(id: string, isAsked: boolean) {
    this.searching.unsubscribe();
    this.leftOutIds.update((ids) =>
      isAsked ? ids.filter((one) => one !== id) : [...ids, id],
    );
  }

  protected search() {
    if (this.isSearching() || !this.askedIds().length) return;
    this.problem.set('');
    this.change.problem.set('');
    this.isStale.set(false);
    this.found.set(null);
    this.isSearching.set(true);
    this.searching = this.api
      .call('repairs.day', {
        params: { day: this.day() },
        body: { lessonIds: this.askedIds(), scope: this.scope() },
      })
      .subscribe({
        next: ({ proposals }) => this.found.set(proposals),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
    this.searching.add(() => this.isSearching.set(false));
  }

  protected widen() {
    this.choose('wholeSchool');
    this.search();
  }

  protected accept() {
    const chosen = this.chosen();
    if (!chosen) return;
    const moves = chosen.moves.map(
      ({ lesson, version, day, startMinute, roomIds }) => ({
        id: lesson.id,
        version,
        day,
        startMinute,
        roomIds,
      }),
    );
    this.change.send(
      this.api.call('day_changes.move_all', {
        body: { isUrgent: this.isUrgent(), moves },
      }),
      () => {
        this.toaster.show(
          `${counted(moves.length, 'cours déplacé', 'cours déplacés')}.`,
          { tone: 'success' },
        );
        this.leave();
      },
      (failure) => {
        const isStale = STALE.includes(failure.code);
        this.isStale.set(isStale);
        return isStale ? '' : describeFailure(failure);
      },
    );
  }

  protected leave() {
    void this.router.navigate(['/emploi-du-temps/aujourd-hui'], {
      queryParamsHandling: 'preserve',
    });
  }
}
