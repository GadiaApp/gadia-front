import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  signal,
  untracked,
} from '@angular/core';
import {
  AeBanner,
  AeIcon,
  AeIconButton,
  AeSegmentedControl,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import {
  AeTimetable,
  TimetableCourse,
  TimetablePlace,
} from '@gadia/aether-ui/timetable';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';

import {
  addDays,
  daysOf,
  describeWeek,
  mondayOf,
  Schedule,
} from '../timetable/schedule';
import { DayLesson } from './day-texts';
import { keyOf, ownersOf, Places, showPlaces } from './place-week';

/**
 * The week of the class or of the teacher, where a lesson looks for another place. A free hour, or
 * a lesson to exchange with, is chosen by pressing it.
 */
@Component({
  selector: 'gadia-place-grid',
  imports: [
    AeBanner,
    AeIcon,
    AeIconButton,
    AeSegmentedControl,
    AeSkeletonRows,
    AeTimetable,
  ],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <button
          aeIconButton
          outlined
          icon="caret-left"
          label="Semaine précédente"
          [disabled]="monday() <= first()"
          (click)="move(-7)"
        ></button>
        <button
          aeIconButton
          outlined
          icon="caret-right"
          label="Semaine suivante"
          [disabled]="monday() >= last()"
          (click)="move(7)"
        ></button>
        <p role="status" class="ae-ui ae-strong">{{ period() }}</p>
      </div>
      @if (owners().length > 1) {
        <ae-segmented-control
          label="Emploi du temps à voir"
          [options]="options()"
          [value]="ownerId()"
          (valueChange)="ownerId.set($event ?? '')"
        />
      }
    </div>
    @if (problem()) {
      <ae-banner tone="danger">{{ problem() }}</ae-banner>
    } @else if (week(); as shown) {
      <p class="ae-small ae-muted flex flex-wrap gap-x-4 gap-y-1">
        <span class="inline-flex items-center gap-1"
          ><ae-icon size="sm" weight="fill" name="check-circle" />Libre, ou
          échange possible</span
        >
        <span class="inline-flex items-center gap-1"
          ><ae-icon size="sm" weight="fill" name="warning" />Possible, à
          vérifier</span
        >
        <span class="inline-flex items-center gap-1"
          ><ae-icon size="sm" name="prohibit" />Impossible</span
        >
      </p>
      <div class="overflow-x-auto">
        <ae-timetable
          class="min-w-[44rem]"
          [label]="'Places possibles, ' + owner()?.name"
          [hourHeight]="58"
          [days]="shown.days"
          [slots]="shown.periods"
          [closures]="shown.closures"
          [startHour]="shown.startHour"
          [endHour]="shown.endHour"
          [courses]="shown.courses"
          [places]="shown.places"
          [held]="shown.held"
          (chosen)="exchange($event)"
          (placed)="place($event)"
        />
      </div>
    } @else {
      <ae-skeleton-rows [rows]="8" />
    }
  `,
  host: { class: 'flex min-w-0 flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlaceGrid {
  private readonly api = inject(ApiClient);

  readonly lesson = input.required<DayLesson>();
  readonly found = input.required<Places>();

  /** The last day where a place was looked for */
  readonly until = input.required<string>();

  /** A free hour or another lesson. Empty for the same hour. */
  readonly target = model.required<string>();

  protected readonly first = computed(() => mondayOf(this.lesson().date));
  protected readonly last = computed(() => mondayOf(this.until()));

  /** It follows what is chosen in the list */
  protected readonly monday = linkedSignal(() => {
    const target = this.target();
    const { places, exchanges } = this.found();
    const day =
      places.find((one) => keyOf(one) === target)?.day ??
      exchanges.find(({ id }) => id === target)?.date;
    return mondayOf(day ?? this.lesson().date);
  });

  protected readonly owners = computed(() => ownersOf(this.lesson()));
  protected readonly options = computed(() =>
    this.owners().map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly ownerId = linkedSignal(() => this.owners()[0]?.id ?? '');
  protected readonly owner = computed(() =>
    this.owners().find(({ id }) => id === this.ownerId()),
  );

  /** Null while it is read */
  private readonly schedule = signal<Schedule | null>(null);
  protected readonly problem = signal('');

  protected readonly week = computed(() => {
    const [schedule, owner] = [this.schedule(), this.owner()];
    return (
      schedule &&
      owner &&
      showPlaces({
        schedule,
        owner,
        monday: this.monday(),
        lesson: this.lesson(),
        found: this.found(),
        target: this.target(),
      })
    );
  });
  protected readonly period = computed(() => {
    const [schedule, monday] = [this.schedule(), this.monday()];
    return schedule
      ? describeWeek(schedule, monday, daysOf(schedule, monday).at(-1))
      : describeWeek({ weeks: [] }, monday);
  });

  constructor() {
    effect((onCleanup) => {
      const [owner, monday] = [this.owner(), this.monday()];
      untracked(() => {
        this.schedule.set(null);
        this.problem.set('');
      });
      if (!owner) return;
      const asked = this.api
        .call(
          owner.kind === 'group' ? 'schedules.group' : 'schedules.teacher',
          {
            params: { id: owner.id },
            query: { from: monday, to: addDays(monday, 6) },
          },
        )
        .subscribe({
          next: (schedule) => this.schedule.set(schedule),
          error: (failure: ApiFailure) =>
            this.problem.set(describeFailure(failure)),
        });
      onCleanup(() => asked.unsubscribe());
    });
  }

  protected move(days: number) {
    this.monday.update((monday) => addDays(monday, days));
  }

  protected place({ id }: TimetablePlace) {
    this.target.set(id ?? '');
  }

  /** Pressing what is already chosen gives it up */
  protected exchange({ id }: TimetableCourse) {
    if (!id) return;
    if (id === this.target() || id === this.lesson().id) this.target.set('');
    else if (this.found().exchanges.some((one) => one.id === id))
      this.target.set(id);
  }
}
